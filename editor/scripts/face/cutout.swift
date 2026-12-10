// Subject cutout for generated elements (Apple Vision foreground instance mask, macOS 14+).
// Usage: cutout <in.png> <out.png>
// Writes a PNG with the background made transparent and the result cropped to the subject (+4 % margin).
import AppKit
import CoreImage
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count >= 3, let input = CIImage(contentsOf: URL(fileURLWithPath: args[1])) else {
  FileHandle.standardError.write("usage: cutout <in.png> <out.png>\n".data(using: .utf8)!)
  exit(2)
}
let req = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(ciImage: input, options: [:])
do { try handler.perform([req]) } catch {
  FileHandle.standardError.write("vision failed: \(error)\n".data(using: .utf8)!)
  exit(1)
}
guard let result = req.results?.first, !result.allInstances.isEmpty else {
  FileHandle.standardError.write("no subject found\n".data(using: .utf8)!)
  exit(3)
}
// All instances together = the whole object (a calendar + its checkmark may be two instances).
let buffer = try result.generateMaskedImage(ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: false)
var out = CIImage(cvPixelBuffer: buffer)
let maskBuf = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
let mask = CIImage(cvPixelBuffer: maskBuf)
// Crop to the subject's bounding box with a small margin, so `size` in the renderer means the object.
let ctx = CIContext()
if let cg = ctx.createCGImage(mask, from: mask.extent) {
  let w = cg.width, h = cg.height
  let data = CFDataGetBytePtr(cg.dataProvider!.data)!
  let bpr = cg.bytesPerRow, bpp = cg.bitsPerPixel / 8
  var minX = w, minY = h, maxX = 0, maxY = 0
  for y in 0..<h { for x in 0..<w where data[y * bpr + x * bpp] > 24 {
    minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
  } }
  if maxX > minX && maxY > minY {
    let side = Double(max(maxX - minX, maxY - minY)) * 1.08
    let cx = Double(minX + maxX) / 2, cy = Double(h) - Double(minY + maxY) / 2  // CI origin is bottom-left
    out = out.cropped(to: CGRect(x: cx - side / 2, y: cy - side / 2, width: side, height: side))
  }
}
let rep = NSBitmapImageRep(ciImage: out)
guard let png = rep.representation(using: .png, properties: [:]) else { exit(1) }
try png.write(to: URL(fileURLWithPath: args[2]))
