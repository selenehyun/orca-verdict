import AppKit
import AVFoundation
import CoreText
import ImageIO

struct Mark: Decodable {
    let time: Double
    let image: String
}

struct Point: Decodable {
    let time: Double
    let duration: Double
    let at: [Double]
    let tap: Bool?
}

struct Title: Decodable {
    let time: Double
    let text: String

    init(from decoder: Decoder) throws {
        var row = try decoder.unkeyedContainer()
        time = try row.decode(Double.self)
        text = try row.decode(String.self)
    }
}

struct Timeline: Decodable {
    let size: [Double]
    let titleAt: [Title]
    let stills: [Double]
    let marks: [Mark]
    let pointer: [Point]
}

let args = CommandLine.arguments
guard args.count == 4 else { fatalError("Usage: render <work directory> <output directory> <icon>") }
let work = URL(fileURLWithPath: args[1]), output = URL(fileURLWithPath: args[2])
let timeline = try JSONDecoder().decode(Timeline.self, from: Data(contentsOf: work.appendingPathComponent("timeline.json")))
let width = 1280, height = 912, fps: Int32 = 30, seconds = 40
let stage = CGRect(x: 32, y: 16, width: 1216, height: 790)
let scale = stage.width / timeline.size[0]
let background = CGColor(srgbRed: 10 / 255.0, green: 10 / 255.0, blue: 12 / 255.0, alpha: 1)
let ink = CGColor(srgbRed: 244 / 255.0, green: 244 / 255.0, blue: 246 / 255.0, alpha: 1)
let edge = CGColor(gray: 0.19, alpha: 1)
let blue = CGColor(srgbRed: 0.49, green: 0.71, blue: 1, alpha: 1)
let rgb = CGColorSpace(name: CGColorSpace.sRGB)!

func image(_ url: URL) throws -> CGImage {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let result = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw CocoaError(.fileReadCorruptFile, userInfo: [NSURLErrorKey: url])
    }
    return result
}

let shots = try timeline.marks.map { try image(work.appendingPathComponent($0.image)) }
let icon = try image(URL(fileURLWithPath: args[3]))
let titleFont = CTFontCreateUIFontForLanguage(.emphasizedSystem, 53, nil)!
let brandFont = CTFontCreateUIFontForLanguage(.emphasizedSystem, 27, nil)!

func line(_ text: String, _ font: CTFont) -> CTLine {
    let attributes = [kCTFontAttributeName: font, kCTForegroundColorAttributeName: ink] as CFDictionary
    return CTLineCreateWithAttributedString(CFAttributedStringCreate(nil, text as CFString, attributes))
}

let names = timeline.titleAt.map { line($0.text, titleFont) }
let brand = line("Verdict", brandFont)
let canvas = CGRect(x: 0, y: 0, width: width, height: height)
let rim = CGPath(roundedRect: stage, cornerWidth: 12, cornerHeight: 12, transform: nil)
let picture = CGRect(x: stage.minX, y: stage.maxY - timeline.size[1] * scale,
                     width: stage.width, height: timeline.size[1] * scale)

func ease(_ x: Double) -> Double {
    let a = min(1, max(0, x))
    return a * a * a * (a * (a * 6 - 15) + 10)
}

func draw(_ c: CGContext, at time: Double) {
    c.setFillColor(background)
    c.fill(canvas)
    let title = timeline.titleAt.lastIndex { $0.time <= time } ?? 0
    let titleProgress = title == 0 ? 1 : ease((time - timeline.titleAt[title].time) / 0.25)
    let previous = titleProgress < 0.5 && title > 0
    let shown = previous ? title - 1 : title
    c.setAlpha(previous ? 1 - titleProgress * 2 : titleProgress * 2 - 1)
    c.textPosition = CGPoint(x: 32, y: 840)
    CTLineDraw(names[shown], c)
    c.setAlpha(1)
    c.draw(icon, in: CGRect(x: 1104, y: 838, width: 40, height: 40))
    c.textPosition = CGPoint(x: 1151, y: 850)
    CTLineDraw(brand, c)

    let index = timeline.marks.lastIndex { $0.time <= time } ?? 0
    c.saveGState()
    c.addPath(rim)
    c.clip()
    c.interpolationQuality = .high
    c.draw(shots[index], in: picture)
    if let arrival = timeline.pointer.firstIndex(where: { $0.time > time }) {
        let b = timeline.pointer[arrival], a = timeline.pointer[max(0, arrival - 1)]
        let q = b.duration > 0 ? ease((time - b.time + b.duration) / b.duration) : 0
        let dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1]
        let bow = sin(.pi * q) * min(7, hypot(dx, dy) * 0.04)
        drawPointer(c, a.at[0] + dx * q, a.at[1] + dy * q - bow, at: time)
    } else if let rest = timeline.pointer.last {
        drawPointer(c, rest.at[0], rest.at[1], at: time)
    }
    c.restoreGState()
    c.setStrokeColor(edge)
    c.setLineWidth(1)
    c.addPath(rim)
    c.strokePath()
}

func drawPointer(_ c: CGContext, _ x: Double, _ y: Double, at time: Double) {
    c.saveGState()
    c.translateBy(x: stage.minX + x * scale, y: stage.maxY - y * scale)
    if let tap = timeline.pointer.last(where: { $0.tap == true && $0.time <= time }), time - tap.time < 0.30 {
        let progress = (time - tap.time) / 0.30, radius = 6 + progress * 16
        c.setStrokeColor(blue)
        c.setAlpha((1 - progress) * 0.8)
        c.setLineWidth(2)
        c.strokeEllipse(in: CGRect(x: -radius, y: -radius, width: 2 * radius, height: 2 * radius))
        c.setAlpha(1)
    }
    let outline = CGMutablePath()
    outline.move(to: .zero)
    for (x, y) in [(0.0, -19.0), (4.9, -14.5), (8.0, -22.0), (11.5, -20.4), (8.2, -13.0), (15.3, -13.0)] {
        outline.addLine(to: CGPoint(x: x, y: y))
    }
    outline.closeSubpath()
    c.setLineJoin(.round)
    c.setStrokeColor(ink)
    c.setFillColor(CGColor(gray: 0.045, alpha: 1))
    c.setLineWidth(1.7)
    c.addPath(outline)
    c.drawPath(using: .fillStroke)
    c.restoreGState()
}

let writer = try AVAssetWriter(outputURL: output.appendingPathComponent("main.mp4"), fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width, AVVideoHeightKey: height,
    AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                                AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                                AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 1_550_000, AVVideoMaxKeyFrameIntervalKey: 60,
                                      AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel]
])
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height
])
writer.add(input)
guard writer.startWriting() else { throw writer.error ?? CocoaError(.fileWriteUnknown) }
writer.startSession(atSourceTime: .zero)
let bitmap = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue

for frame in 0 ..< seconds * Int(fps) {
    try autoreleasepool {
        while !input.isReadyForMoreMediaData {
            guard writer.status == .writing else { throw writer.error ?? CocoaError(.fileWriteUnknown) }
            usleep(3_000)
        }
        var pixel: CVPixelBuffer?
        guard let pool = adaptor.pixelBufferPool,
              CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixel) == kCVReturnSuccess,
              let pixel else { throw CocoaError(.fileWriteUnknown) }
        CVPixelBufferLockBaseAddress(pixel, [])
        let c = CGContext(data: CVPixelBufferGetBaseAddress(pixel), width: width, height: height, bitsPerComponent: 8,
                          bytesPerRow: CVPixelBufferGetBytesPerRow(pixel), space: rgb, bitmapInfo: bitmap)!
        draw(c, at: Double(frame) / Double(fps))
        if let i = timeline.stills.firstIndex(where: { Int(($0 * Double(fps)).rounded()) == frame }) {
            let path = output.appendingPathComponent(String(format: "part-%02d.png", i + 1))
            let destination = CGImageDestinationCreateWithURL(path as CFURL, "public.png" as CFString, 1, nil)!
            CGImageDestinationAddImage(destination, c.makeImage()!, nil)
            guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
        }
        CVPixelBufferUnlockBaseAddress(pixel, [])
        guard adaptor.append(pixel, withPresentationTime: CMTime(value: Int64(frame), timescale: fps)) else {
            throw writer.error ?? CocoaError(.fileWriteUnknown)
        }
    }
}
writer.endSession(atSourceTime: CMTime(value: Int64(seconds), timescale: 1))
input.markAsFinished()
await writer.finishWriting()
guard writer.status == .completed else { throw writer.error ?? CocoaError(.fileWriteUnknown) }

let movie = output.appendingPathComponent("main.mp4")
let bytes = try movie.resourceValues(forKeys: [.fileSizeKey]).fileSize!
guard bytes < 10_000_000 else { fatalError("MP4 exceeds 10 MB: \(bytes) bytes") }
let asset = AVURLAsset(url: movie)
guard let track = try await asset.loadTracks(withMediaType: .video).first,
      try await asset.load(.duration).seconds == Double(seconds),
      try await track.load(.formatDescriptions).first.map(CMFormatDescriptionGetMediaSubType) == kCMVideoCodecType_H264 else {
    fatalError("Expected a 40-second H.264 movie")
}
let reader = try AVAssetReader(asset: asset)
let decoded = AVAssetReaderTrackOutput(track: track, outputSettings: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
])
reader.add(decoded)
guard reader.startReading() else { throw reader.error ?? CocoaError(.fileReadCorruptFile) }
var signatures: [[UInt8]] = []
while let sample = decoded.copyNextSampleBuffer() {
    guard let pixel = sample.imageBuffer,
          CVPixelBufferGetWidth(pixel) == width, CVPixelBufferGetHeight(pixel) == height,
          sample.presentationTimeStamp == CMTime(value: Int64(signatures.count), timescale: fps) else {
        fatalError("Invalid frame at index \(signatures.count)")
    }
    CVPixelBufferLockBaseAddress(pixel, .readOnly)
    let luma = CVPixelBufferGetBaseAddressOfPlane(pixel, 0)!.assumingMemoryBound(to: UInt8.self)
    let rowBytes = CVPixelBufferGetBytesPerRowOfPlane(pixel, 0)
    var signature: [UInt8] = []
    for y in stride(from: 116, to: height - 16, by: 16) {
        for x in stride(from: 42, to: width - 32, by: 16) {
            signature.append(luma[y * rowBytes + x])
        }
    }
    CVPixelBufferUnlockBaseAddress(pixel, .readOnly)
    guard signature.max() ?? 0 > 44 else { fatalError("Blank stage at frame \(signatures.count)") }
    signatures.append(signature)
}
guard reader.status == .completed, signatures.count == seconds * Int(fps) else {
    fatalError("Expected \(seconds * Int(fps)) frames, decoded \(signatures.count)")
}
func difference(_ a: [UInt8], _ b: [UInt8]) -> Double {
    let sum = zip(a, b).reduce(0) { $0 + abs(Int($1.0) - Int($1.1)) }
    return Double(sum) / Double(a.count)
}
for next in 2 ..< signatures.count {
    let (a, b, c) = (signatures[next - 2], signatures[next - 1], signatures[next])
    if difference(a, c) < 1.8 && min(difference(a, b), difference(b, c)) > 4 {
        fatalError("Single-frame flash at frame \(next - 1)")
    }
}
print("Verified \(signatures.count) frames, \(seconds) seconds, \(bytes) bytes, H.264")
