import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Detection } from '@mediapipe/tasks-vision'
import { actionFromDetections, ridingAction } from '../lib/riding-action'

function detection(categoryName: string, x: number, y: number, width: number, height: number, score = 0.75): Detection {
  return {
    categories: [{ categoryName, score, index: 0, displayName: '' }],
    boundingBox: { originX: x, originY: y, width, height, angle: 0 },
    keypoints: [],
  }
}

const person = detection('person', 100, 50, 60, 140)
const board = detection('skateboard', 90, 185, 80, 12)
const bike = detection('bicycle', 70, 115, 165, 95)

test('riding hints pair equipment with a plausible rider', () => {
  assert.equal(actionFromDetections([person, board]), 'skateboard')
  assert.equal(actionFromDetections([bike, person]), 'bicycle')
  assert.equal(actionFromDetections([person, detection('skateboard', 95, 200, 85, 14)]), 'skateboard')
})

test('a bystander, equipment alone and weak detections give no riding hint', () => {
  assert.equal(actionFromDetections([board, bike]), null)
  assert.equal(actionFromDetections([person]), null)
  assert.equal(actionFromDetections([person, detection('bicycle', 270, 115, 165, 95)]), null)
  assert.equal(actionFromDetections([person, detection('skateboard', 90, 54, 80, 12)]), null)
  assert.equal(actionFromDetections([person, detection('skateboard', 90, 185, 80, 12, 0.1)]), null)
})

test('no detector is loaded on the server', async () => {
  assert.equal(await ridingAction({ width: 400, height: 300 } as HTMLCanvasElement), null)
})
