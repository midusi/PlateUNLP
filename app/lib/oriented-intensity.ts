export function orientedIntensity(intensityArr: number[], mirrored: boolean): number[] {
  return mirrored ? [...intensityArr].reverse() : intensityArr
}
