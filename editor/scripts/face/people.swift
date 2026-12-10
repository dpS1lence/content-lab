// People matte for "behind the speaker" effects (Apple Vision person segmentation, accurate quality).
// Usage: people <frames-dir> <masks-dir>
// For every PNG frame in <frames-dir> (sorted by name) writes a grayscale PNG of the same name and size to
// <masks-dir>: white = people, black = background. ffmpeg then alpha-merges frames + masks into a cut-out video.
import CoreImage
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count >= 3 else {
  FileHandle.standardError.write("usage: people <frames-dir> <masks-dir>\n".data(using: .utf8)!)
  exit(2)
}
let fm = FileManager.default
let inDir = URL(fileURLWithPath: args[1])
let outDir = URL(fileURLWithPath: args[2])
try? fm.createDirectory(at: outDir, withIntermediateDirectories: true)
let files = (try fm.contentsOfDirectory(atPath: inDir.path)).filter { $0.hasSuffix(".png") }.sorted()
let ctx = CIContext()
let gray = CGColorSpaceCreateDeviceGray()
var done = 0
for name in files {
  autoreleasepool {
    guard let image = CIImage(contentsOf: inDir.appendingPathComponent(name)) else { return }
    let req = VNGeneratePersonSegmentationRequest()
    req.qualityLevel = .accurate
    req.outputPixelFormat = kCVPixelFormatType_OneComponent8
    let handler = VNImageRequestHandler(ciImage: image, options: [:])
    do { try handler.perform([req]) } catch { return }
    guard let buf = req.results?.first?.pixelBuffer else { return }
    var mask = CIImage(cvPixelBuffer: buf)
    // The matte comes out smaller than the frame: scale it back up to the frame size.
    let sx = image.extent.width / mask.extent.width
    let sy = image.extent.height / mask.extent.height
    mask = mask.transformed(by: CGAffineTransform(scaleX: sx, y: sy)).cropped(to: image.extent)
    let url = outDir.appendingPathComponent(name)
    try? ctx.writePNGRepresentation(of: mask, to: url, format: .L8, colorSpace: gray)
    done += 1
  }
}
print("\(done)/\(files.count) masks")
