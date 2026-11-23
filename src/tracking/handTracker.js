import { HandLandmarker, FilesetResolver, DrawingUtils } from '@mediapipe/tasks-vision'

// Handles the webcam + MediaPipe hand tracking + drawing the skeleton
export class HandTracker {
  constructor(video, canvas) {
    this.video = video
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.landmarker = null
    this.drawer = null
    this.lastVideoTime = -1
    this.ready = false
  }

  // Load the model, then turn on the webcam
  async start() {
    const vision = await FilesetResolver.forVisionTasks('/wasm')

    this.landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: '/models/hand_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.6, // how sure it must be to find a NEW hand (default 0.5)
      minHandPresenceConfidence: 0.6,  // how sure it must be that the hand is still there
      minTrackingConfidence: 0.6,      // how sure it must be to keep following the hand
    })

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480 },
    })
    this.video.srcObject = stream
    await new Promise((resolve) => (this.video.onloadeddata = resolve))

    this.canvas.width = this.video.videoWidth
    this.canvas.height = this.video.videoHeight
    this.drawer = new DrawingUtils(this.ctx)
    this.ready = true
  }

  // Call this every frame.
  // Returns hand results when there is a new video frame, otherwise null.
  update() {
    if (!this.ready) return null
    if (this.video.currentTime === this.lastVideoTime) return null
    this.lastVideoTime = this.video.currentTime

    const results = this.landmarker.detectForVideo(this.video, performance.now())
    this.drawSkeleton(results.landmarks)
    return results
  }

  drawSkeleton(hands) {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    for (const hand of hands) {
      this.drawer.drawConnectors(hand, HandLandmarker.HAND_CONNECTIONS, {
        color: '#00FFAA',
        lineWidth: 4,
      })
      this.drawer.drawLandmarks(hand, { color: '#FF3366', radius: 4 })
    }
  }
}
