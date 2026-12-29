import { LANE_CENTERS } from './lanes.js'

// Course Z increases in the direction of travel. Local mesh Z is reversed.
export const deckTopY = 2.4
export const stepTolerance = 0.16
export const runnerRadius = 0.32
export const noseClearance = runnerRadius + 0.025
export const isTrain = (row) => row?.variant === 'roof' || row?.ramp != null
export const trains = LANE_CENTERS.map((x, lane) => {
  const section = (minZ, maxZ, minY, width = 2.21) =>
    Object.freeze({
      lane,
      minX: x - width / 2,
      maxX: x + width / 2,
      minZ,
      maxZ,
      minY,
      maxY: deckTopY,
      deckTopY,
    })
  return Object.freeze({
    ramp: section(-11, -4, 0, 2.17),
    first: section(-4, 3, 0.22),
    coupler: section(3, 5, 2.28, 1.26),
    second: section(5, 11, 0.22),
    wagon: section(0, 9.5, 0.22),
  })
})
export const lengthOf = (part) => part.maxZ - part.minZ
export const widthOf = (part) => part.maxX - part.minX
export const centerZ = (part) => -(part.maxZ + part.minZ) / 2
export const rampHeight = (part, z) =>
  part.minY + (part.maxY - part.minY) * Math.max(0, Math.min(1, (z - part.minZ) / lengthOf(part)))

export function trainPart(row, lane, z) {
  const { ramp, first, coupler, second, wagon } = trains[lane]
  if (row.ramp !== lane)
    return row.pattern[lane] === 'w' && z >= wagon.minZ && z < wagon.maxZ ? wagon : null
  if (z < ramp.minZ || z >= second.maxZ) return null
  return z < ramp.maxZ ? ramp : z < first.maxZ ? first : z < coupler.maxZ ? coupler : second
}

// Sweep the leading face of the runner as well as the feet. Even at
// maximum boost a tick is shorter than the shortest coach body.
export function contactPart(row, lane, z) {
  const part = trainPart(row, lane, z)
  const front = trainPart(row, lane, z + runnerRadius)
  if (front && (!part || part === trains[lane].coupler)) return front
  // A sideways swipe must clear the tail with the whole body.
  return part || trainPart(row, lane, z - runnerRadius)
}

export function overlaps(part, x, y, z, height) {
  return (
    x + runnerRadius > part.minX &&
    x - runnerRadius < part.maxX &&
    z + runnerRadius >= part.minZ &&
    z - runnerRadius < part.maxZ &&
    y < part.maxY &&
    y + height > part.minY
  )
}
