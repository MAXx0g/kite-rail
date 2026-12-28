// Metres along travel relative to row.z. Local mesh Z points backwards.
export const deckTopY = 2.4
export const stepTolerance = 0.16
export const trains = [0, 1, 2].map((lane) => {
  const section = (minZ, maxZ, minY) => Object.freeze({ lane, minZ, maxZ, minY, deckTopY })
  return Object.freeze({
    ramp: section(-11, -4, 0),
    first: section(-4, 3, 0.22),
    coupler: section(3, 5, 2.28),
    second: section(5, 11, 0.22),
    wagon: section(0, 9.5, 0.22),
  })
})
export const lengthOf = (part) => part.maxZ - part.minZ
export const centerZ = (part) => -(part.maxZ + part.minZ) / 2
export const rampHeight = (part, z) =>
  part.minY + (part.deckTopY - part.minY) * Math.max(0, Math.min(1, (z - part.minZ) / lengthOf(part)))
export function trainPart(row, lane, z) {
  const { ramp, first, coupler, second, wagon } = trains[lane]
  if (row.ramp !== lane)
    return row.pattern[lane] === 'w' && z >= wagon.minZ && z < wagon.maxZ ? wagon : null
  if (z < ramp.minZ || z >= second.maxZ) return null
  return z < ramp.maxZ ? ramp : z < first.maxZ ? first : z < coupler.maxZ ? coupler : second
}
