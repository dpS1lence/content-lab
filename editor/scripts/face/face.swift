// Face tracker for the Video Lab (Apple Vision, no dependencies).
// Usage: face <video> [hopMs=200]
// Prints JSON: {"hopMs":200,"samples":[[x,y,w,h,eyeRatio] | null, ...]}
//   x,y,w,h: largest face, normalized to the upright frame, origin top-left.
//   eyeRatio: mean eye height/width from landmarks (open ≈ 0.25+, closed < 0.1); -1 when unknown.
import AVFoundation
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count >= 2 else {
  FileHandle.standardError.write("usage: face <video> [hopMs]\n".data(using: .utf8)!)
  exit(2)
}
let url = URL(fileURLWithPath: args[1])
let hopMs = args.count >= 3 ? Int(args[2]) ?? 200 : 200

let asset = AVURLAsset(url: url)
let duration = CMTimeGetSeconds(asset.duration)
let gen = AVAssetImageGenerator(asset: asset)
gen.appliesPreferredTrackTransform = true  // phone footage: upright frames
gen.maximumSize = CGSize(width: 720, height: 720)
let tol = CMTime(value: 40, timescale: 1000)
gen.requestedTimeToleranceBefore = tol
gen.requestedTimeToleranceAfter = tol

func eyeRatio(_ r: VNFaceLandmarkRegion2D?) -> Double? {
  guard let pts = r?.normalizedPoints, pts.count >= 4 else { return nil }
  let xs = pts.map { Double($0.x) }
  let ys = pts.map { Double($0.y) }
  let w = (xs.max()! - xs.min()!)
  guard w > 0 else { return nil }
  return (ys.max()! - ys.min()!) / w
}

var samples: [String] = []
let n = Int((duration * 1000) / Double(hopMs))
for i in 0...max(0, n) {
  let t = CMTime(value: CMTimeValue(i * hopMs), timescale: 1000)
  guard let img = try? gen.copyCGImage(at: t, actualTime: nil) else {
    samples.append("null")
    continue
  }
  let req = VNDetectFaceLandmarksRequest()
  let handler = VNImageRequestHandler(cgImage: img, options: [:])
  try? handler.perform([req])
  guard let faces = req.results, let f = faces.max(by: { $0.boundingBox.width * $0.boundingBox.height < $1.boundingBox.width * $1.boundingBox.height }) else {
    samples.append("null")
    continue
  }
  let b = f.boundingBox
  let ratios = [eyeRatio(f.landmarks?.leftEye), eyeRatio(f.landmarks?.rightEye)].compactMap { $0 }
  let eye = ratios.isEmpty ? -1 : ratios.reduce(0, +) / Double(ratios.count)
  let y = 1 - Double(b.origin.y + b.height)
  samples.append(String(format: "[%.4f,%.4f,%.4f,%.4f,%.3f]", Double(b.origin.x), y, Double(b.width), Double(b.height), eye))
}
print("{\"hopMs\":\(hopMs),\"samples\":[\(samples.joined(separator: ","))]}")
