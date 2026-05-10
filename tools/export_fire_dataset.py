#!/usr/bin/env python3
from __future__ import annotations

import argparse
import base64
import bisect
import json
import math
import shutil
import sqlite3
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any


DEFAULT_DB_PATH = Path("/Users/nkosinathikhumalo/sota/orchestrator/sim_logs.sqlite3")
DEFAULT_OUTPUT_ROOT = Path("/Users/nkosinathikhumalo/sota/data/fire_dataset")


@dataclass
class Vec3:
    x: float
    y: float
    z: float


def main() -> int:
    parser = argparse.ArgumentParser(description="Export fire training images from orchestrator logs.")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--output-root", type=Path, default=DEFAULT_OUTPUT_ROOT)
    parser.add_argument("--session-id", type=int, default=None)
    parser.add_argument("--positive-aim-deg", type=float, default=15.0)
    parser.add_argument("--negative-aim-deg", type=float, default=45.0)
    parser.add_argument("--default-lidar-range-m", type=float, default=300.0)
    parser.add_argument("--clip-fps", type=int, default=1)
    args = parser.parse_args()

    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row

    session = select_session(conn, args.session_id)
    objectives = json.loads(session["objectives_json"] or "{}")
    meters_per_unit = float(session["meters_per_unit"] or 1.0)
    fire_hazards = {
        str(hazard.get("id")): hazard
        for hazard in objectives.get("buildingHazards", [])
        if hazard.get("type") == "fire"
    }

    sensor_manifests, lidar_ranges = load_sensor_manifests(conn, session["id"], args.default_lidar_range_m)
    tick_index = load_tick_index(conn, session["id"])
    captures = conn.execute(
        """
        SELECT *
        FROM sensor_captures
        WHERE session_id = ? AND sensor_type = 'camera'
        ORDER BY world_time_ms ASC, id ASC
        """,
        (session["id"],),
    ).fetchall()

    session_dir = args.output_root / f"session_{session['id']:04d}_{session['scenario_name']}"
    ensure_dirs(session_dir)

    exported_counts = {"positive": 0, "negative": 0, "ambiguous": 0}
    metadata_files = {
        label: (session_dir / label / "metadata.jsonl").open("w", encoding="utf-8")
        for label in exported_counts
    }

    try:
        for capture in captures:
            tick = nearest_tick(tick_index.get(str(capture["agent_id"]) or "", []), int(capture["world_time_ms"] or 0))
            if tick is None:
                continue

            sensor_manifest = sensor_manifests.get((str(capture["agent_id"]), str(capture["sensor_id"])), {})
            lidar_range_m = lidar_ranges.get(str(capture["agent_id"]), args.default_lidar_range_m)
            derived = derive_capture_tags(capture, tick, sensor_manifest, fire_hazards, lidar_range_m, meters_per_unit)
            payload = json.loads(capture["payload_json"] or "{}")
            snapshot = payload.get("snapshot") or {}
            image_url = str(snapshot.get("imageUrl") or "")
            if not image_url.startswith("data:image/"):
                continue

            label = classify_capture(
                derived,
                positive_aim_deg=args.positive_aim_deg,
                negative_aim_deg=args.negative_aim_deg,
            )
            filename = (
                f"{exported_counts[label]:06d}_t{int(capture['world_time_ms'] or 0)}_"
                f"{capture['agent_id']}_{capture['sensor_id']}{extension_from_data_url(image_url)}"
            )
            image_path = session_dir / label / "images" / filename
            decode_data_url_to_file(image_url, image_path)

            metadata = {
                "capture_id": capture["id"],
                "session_id": session["id"],
                "scenario_name": session["scenario_name"],
                "world_time_ms": int(capture["world_time_ms"] or 0),
                "agent_id": capture["agent_id"],
                "sensor_id": capture["sensor_id"],
                "label": label,
                "image_path": str(image_path),
                "image_timestamp_ms": snapshot.get("timestampMs"),
                "nearest_fire_id": derived["nearest_fire_id"],
                "nearest_fire_distance_m": derived["nearest_fire_distance_m"],
                "fire_aim_error_deg": derived["fire_aim_error_deg"],
                "in_lidar_range": derived["in_lidar_range"],
                "is_banking": derived["is_banking"],
                "heading_deg": float(capture["heading_deg"] or 0.0),
                "pitch_deg": float(capture["pitch_deg"] or 0.0),
                "roll_deg": float(capture["roll_deg"] or 0.0),
                "sensor_pan_deg": float(capture["sensor_pan_deg"] or 0.0),
                "sensor_tilt_deg": float(capture["sensor_tilt_deg"] or 0.0),
                "sensor_position": derived["sensor_position"],
                "sensor_forward": derived["sensor_forward"],
                "fire_position": derived["fire_position"],
            }
            metadata_files[label].write(json.dumps(metadata) + "\n")
            exported_counts[label] += 1
    finally:
        for file in metadata_files.values():
            file.close()
        conn.close()

    for label in exported_counts:
        maybe_make_clip(session_dir / label, args.clip_fps)

    print(json.dumps({
        "session_id": session["id"],
        "scenario_name": session["scenario_name"],
        "output_dir": str(session_dir),
        "counts": exported_counts,
    }, indent=2))
    return 0


def select_session(conn: sqlite3.Connection, session_id: int | None) -> sqlite3.Row:
    if session_id is None:
        row = conn.execute(
            "SELECT id, scenario_name, meters_per_unit, objectives_json FROM sessions ORDER BY id DESC LIMIT 1"
        ).fetchone()
    else:
        row = conn.execute(
            "SELECT id, scenario_name, meters_per_unit, objectives_json FROM sessions WHERE id = ?",
            (session_id,),
        ).fetchone()
    if row is None:
        raise SystemExit("No session found")
    return row


def load_sensor_manifests(
    conn: sqlite3.Connection,
    session_id: int,
    default_lidar_range_m: float,
) -> tuple[dict[tuple[str, str], dict[str, Any]], dict[str, float]]:
    manifests: dict[tuple[str, str], dict[str, Any]] = {}
    lidar_ranges: dict[str, float] = {}
    rows = conn.execute(
        """
        SELECT payload_json
        FROM raw_events
        WHERE session_id = ? AND event_type = 'agent_spawned'
        ORDER BY id ASC
        """,
        (session_id,),
    ).fetchall()
    for row in rows:
        payload = json.loads(row["payload_json"] or "{}")
        agent_id = str(payload.get("agentId") or "")
        for sensor in payload.get("sensors") or []:
            sensor_id = str(sensor.get("sensorId") or "")
            manifests[(agent_id, sensor_id)] = sensor
            if sensor.get("type") == "lidar":
                lidar_ranges[agent_id] = float((sensor.get("config") or {}).get("maxRangeM", default_lidar_range_m))
    return manifests, lidar_ranges


def load_tick_index(conn: sqlite3.Connection, session_id: int) -> dict[str, list[sqlite3.Row]]:
    rows = conn.execute(
        """
        SELECT *
        FROM agent_ticks
        WHERE session_id = ?
        ORDER BY agent_id ASC, world_time_ms ASC
        """,
        (session_id,),
    ).fetchall()
    index: dict[str, list[sqlite3.Row]] = {}
    for row in rows:
        index.setdefault(str(row["agent_id"]), []).append(row)
    return index


def nearest_tick(rows: list[sqlite3.Row], world_time_ms: int) -> sqlite3.Row | None:
    if not rows:
        return None
    times = [int(row["world_time_ms"]) for row in rows]
    pos = bisect.bisect_right(times, world_time_ms) - 1
    if pos < 0:
        pos = 0
    if pos + 1 < len(rows) and abs(times[pos + 1] - world_time_ms) < abs(times[pos] - world_time_ms):
        pos += 1
    return rows[pos]


def derive_capture_tags(
    capture: sqlite3.Row,
    tick: sqlite3.Row,
    sensor_manifest: dict[str, Any],
    fire_hazards: dict[str, dict[str, Any]],
    lidar_range_m: float,
    meters_per_unit: float,
) -> dict[str, Any]:
    agent_position = Vec3(
        float(tick["position_x"] or 0.0),
        float(tick["position_y"] or 0.0),
        float(tick["position_z"] or 0.0),
    )
    agent_orientation = {
        "headingDeg": float(capture["heading_deg"] or tick["heading_deg"] or 0.0),
        "pitchDeg": float(capture["pitch_deg"] or tick["pitch_deg"] or 0.0),
        "rollDeg": float(capture["roll_deg"] or tick["roll_deg"] or 0.0),
    }
    sensor_position, sensor_forward = resolve_sensor_pose(
        agent_position,
        agent_orientation,
        sensor_manifest.get("offset") or {"x": 0.0, "y": 0.0, "z": 0.0},
        {
            "panDeg": float(capture["sensor_pan_deg"] or 0.0),
            "tiltDeg": float(capture["sensor_tilt_deg"] or 0.0),
        },
    )

    nearest_fire_id = str(capture["nearest_fire_id"] or "")
    fire = fire_hazards.get(nearest_fire_id)
    if fire is None and fire_hazards:
        fire = min(
            fire_hazards.values(),
            key=lambda hazard: distance_sq(sensor_position, world_position_to_vec3(hazard.get("worldPosition") or {})),
        )
        nearest_fire_id = str(fire.get("id") or "")

    if fire is None:
        return {
            "nearest_fire_id": None,
            "nearest_fire_distance_m": None,
            "fire_aim_error_deg": None,
            "in_lidar_range": False,
            "is_banking": abs(float(capture["roll_deg"] or 0.0)) >= 12.0,
            "sensor_position": sensor_position.__dict__,
            "sensor_forward": sensor_forward.__dict__,
            "fire_position": None,
        }

    fire_position = world_position_to_vec3(fire.get("worldPosition") or {})
    delta = sub_vec3(fire_position, sensor_position)
    distance_world = length(delta)
    distance_m = distance_world * meters_per_unit
    direction = normalize(delta)
    aim_error_deg = angle_between_deg(sensor_forward, direction)
    is_banking = abs(float(capture["roll_deg"] or 0.0)) >= 12.0
    return {
        "nearest_fire_id": nearest_fire_id,
        "nearest_fire_distance_m": distance_m,
        "fire_aim_error_deg": aim_error_deg,
        "in_lidar_range": distance_m <= lidar_range_m,
        "is_banking": is_banking,
        "sensor_position": sensor_position.__dict__,
        "sensor_forward": sensor_forward.__dict__,
        "fire_position": fire_position.__dict__,
    }


def classify_capture(
    derived: dict[str, Any],
    *,
    positive_aim_deg: float,
    negative_aim_deg: float,
) -> str:
    distance_m = derived["nearest_fire_distance_m"]
    aim_error_deg = derived["fire_aim_error_deg"]
    if distance_m is not None and aim_error_deg is not None:
        if derived["in_lidar_range"] and derived["is_banking"] and aim_error_deg <= positive_aim_deg:
            return "positive"
        if (not derived["in_lidar_range"]) and aim_error_deg >= negative_aim_deg:
            return "negative"
    return "ambiguous"


def resolve_sensor_pose(
    agent_position: Vec3,
    agent_orientation: dict[str, float],
    sensor_offset: dict[str, Any],
    sensor_orientation: dict[str, float],
) -> tuple[Vec3, Vec3]:
    forward, right, up = make_body_basis(agent_orientation)
    offset = combine_offset(sensor_offset, forward, right, up)
    sensor_position = add_vec3(agent_position, offset)
    pan_forward = rotate_around_axis(forward, up, float(sensor_orientation.get("panDeg", 0.0)))
    panned_right = rotate_around_axis(right, up, float(sensor_orientation.get("panDeg", 0.0)))
    look_direction = rotate_around_axis(pan_forward, panned_right, -float(sensor_orientation.get("tiltDeg", 0.0)))
    return sensor_position, normalize(look_direction)


def make_body_basis(orientation: dict[str, float]) -> tuple[Vec3, Vec3, Vec3]:
    heading_rad = math.radians(float(orientation.get("headingDeg", 0.0)))
    pitch_rad = math.radians(float(orientation.get("pitchDeg", 0.0)))
    roll_rad = math.radians(float(orientation.get("rollDeg", 0.0)))
    ch = math.cos(heading_rad)
    sh = math.sin(heading_rad)
    cp = math.cos(pitch_rad)
    sp = math.sin(pitch_rad)
    cr = math.cos(roll_rad)
    sr = math.sin(roll_rad)
    forward = normalize(Vec3(sh * cp, sp, ch * cp))
    right = normalize(Vec3(ch * cr + sh * sp * sr, -cp * sr, -sh * cr + ch * sp * sr))
    up = normalize(cross(forward, right))
    return forward, right, up


def combine_offset(offset: dict[str, Any], forward: Vec3, right: Vec3, up: Vec3) -> Vec3:
    ox = float(offset.get("x", 0.0))
    oy = float(offset.get("y", 0.0))
    oz = float(offset.get("z", 0.0))
    return Vec3(
        forward.x * ox + right.x * oy + up.x * oz,
        forward.y * ox + right.y * oy + up.y * oz,
        forward.z * ox + right.z * oy + up.z * oz,
    )


def rotate_around_axis(vector: Vec3, axis: Vec3, angle_deg: float) -> Vec3:
    angle_rad = math.radians(angle_deg)
    axis_unit = normalize(axis)
    cos_v = math.cos(angle_rad)
    sin_v = math.sin(angle_rad)
    dot_v = dot(axis_unit, vector)
    return normalize(
        Vec3(
            vector.x * cos_v + (axis_unit.y * vector.z - axis_unit.z * vector.y) * sin_v + axis_unit.x * dot_v * (1 - cos_v),
            vector.y * cos_v + (axis_unit.z * vector.x - axis_unit.x * vector.z) * sin_v + axis_unit.y * dot_v * (1 - cos_v),
            vector.z * cos_v + (axis_unit.x * vector.y - axis_unit.y * vector.x) * sin_v + axis_unit.z * dot_v * (1 - cos_v),
        )
    )


def world_position_to_vec3(value: dict[str, Any]) -> Vec3:
    return Vec3(float(value.get("x", 0.0)), float(value.get("y", 0.0)), float(value.get("z", 0.0)))


def add_vec3(a: Vec3, b: Vec3) -> Vec3:
    return Vec3(a.x + b.x, a.y + b.y, a.z + b.z)


def sub_vec3(a: Vec3, b: Vec3) -> Vec3:
    return Vec3(a.x - b.x, a.y - b.y, a.z - b.z)


def cross(a: Vec3, b: Vec3) -> Vec3:
    return Vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)


def dot(a: Vec3, b: Vec3) -> float:
    return a.x * b.x + a.y * b.y + a.z * b.z


def length(v: Vec3) -> float:
    return math.sqrt(dot(v, v))


def normalize(v: Vec3) -> Vec3:
    magnitude = length(v)
    if magnitude < 1e-9:
        return Vec3(0.0, 0.0, 1.0)
    return Vec3(v.x / magnitude, v.y / magnitude, v.z / magnitude)


def distance_sq(a: Vec3, b: Vec3) -> float:
    dx = a.x - b.x
    dy = a.y - b.y
    dz = a.z - b.z
    return dx * dx + dy * dy + dz * dz


def angle_between_deg(a: Vec3, b: Vec3) -> float:
    value = max(-1.0, min(1.0, dot(normalize(a), normalize(b))))
    return math.degrees(math.acos(value))


def ensure_dirs(session_dir: Path) -> None:
    for label in ("positive", "negative", "ambiguous"):
        (session_dir / label / "images").mkdir(parents=True, exist_ok=True)


def extension_from_data_url(data_url: str) -> str:
    if data_url.startswith("data:image/jpeg"):
        return ".jpg"
    if data_url.startswith("data:image/png"):
        return ".png"
    if data_url.startswith("data:image/webp"):
        return ".webp"
    return ".bin"


def decode_data_url_to_file(data_url: str, output_path: Path) -> None:
    header, encoded = data_url.split(",", 1)
    output_path.write_bytes(base64.b64decode(encoded))


def maybe_make_clip(label_dir: Path, fps: int) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        return
    images = sorted((label_dir / "images").glob("*"))
    if not images:
        return
    concat_path = label_dir / "frames.txt"
    with concat_path.open("w", encoding="utf-8") as handle:
        for image in images:
            handle.write(f"file '{image.as_posix()}'\n")
            handle.write(f"duration {1 / max(fps, 1):.6f}\n")
        handle.write(f"file '{images[-1].as_posix()}'\n")
    output_path = label_dir / "clip.mp4"
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_path),
            "-vf",
            f"fps={fps}",
            "-pix_fmt",
            "yuv420p",
            str(output_path),
        ],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


if __name__ == "__main__":
    raise SystemExit(main())
