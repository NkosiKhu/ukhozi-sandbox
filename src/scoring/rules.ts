import type { HazardType } from './types'

export const CONNECTIVITY_CHECK_INTERVAL_MS = 5_000
export const CONNECTIVITY_SERVICE_RADIUS_M = 35
export const CONNECTIVITY_INTERVAL_POINTS = 1
export const CONNECTIVITY_COMMAND_LINK_M = 180
export const CONNECTIVITY_LINK_DISTANCE_M: Record<'fixed_wing' | 'quadcopter', number> = {
  fixed_wing: 260,
  quadcopter: 140,
}

export const IDENTIFICATION_POINTS: Record<HazardType, number> = {
  fire: 5,
  help: 5,
  debris: 5,
  unknown: 2,
}

export const WRONG_TYPE_POINTS = 1
export const INVALID_REPORT_PENALTY = -2
export const HAZARD_VISIT_POINTS = 3
