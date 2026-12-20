// A visual hint for review. A still photo cannot establish motion or identify the rider.
import type { Detection, ObjectDetector } from '@mediapipe/tasks-vision'

type Gear = 'skateboard' | 'bicycle'
const ROOT = '/riding-detector'
let detector: Promise<ObjectDetector | null> | undefined

async function loadDetector() {
  const { FilesetResolver, ObjectDetector } = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks(ROOT)
  return ObjectDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${ROOT}/efficientdet_lite0.tflite`, delegate: 'CPU' },
    runningMode: 'IMAGE',
    categoryAllowlist: ['person', 'skateboard', 'bicycle'],
    scoreThreshold: 0.35,
  })
}

export function actionFromDetections(detections: Detection[]): Gear | null {
  const people = detections.filter(d => d.categories[0]?.categoryName === 'person' && d.categories[0].score >= 0.45)
  for (const { categories, boundingBox: gear } of detections) {
    const kind = categories[0]?.categoryName
    if (!gear || (kind !== 'skateboard' && kind !== 'bicycle') || categories[0].score < 0.35) continue
    for (const { boundingBox: person } of people) {
      if (!person || person.height <= 0 || person.width <= 0) continue
      // Check that the gear is under or across the rider's legs, at a compatible scale.
      const gap = Math.abs(person.originX + person.width / 2 - gear.originX - gear.width / 2)
      if (gap > person.width / 2 + gear.width * 0.3) continue
      const y = (gear.originY + gear.height / 2 - person.originY) / person.height
      const scale = Math.max(gear.width, gear.height) / person.height
      if (kind === 'skateboard' && y >= 0.72 && y <= 1.32 && scale >= 0.08 && scale <= 1.5) return kind
      if (kind === 'bicycle' && y >= 0.48 && y <= 1.25 && scale >= 0.32 && scale <= 2.4) return kind
    }
  }
  return null
}

// Load once per tab, on the first photo. Keep the whole batch usable on slow or unsupported devices.
export async function ridingAction(image: HTMLCanvasElement): Promise<Gear | null> {
  if (typeof window === 'undefined' || !image.width || !image.height) return null
  try {
    detector ??= Promise.race([
      loadDetector(),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 12000)),
    ]).catch(() => null)
    const model = await detector
    return model ? actionFromDetections(model.detect(image).detections) : null
  } catch {
    return null
  }
}
