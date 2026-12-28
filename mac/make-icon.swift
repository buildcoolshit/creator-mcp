// Renders the Creator MCP app icon at every size macOS needs, into an .iconset folder.
// Usage: swift mac/make-icon.swift <out.iconset>
import AppKit

let out = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

func render(_ px: Int) -> Data {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
        hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = CGFloat(px) / 1024
    // macOS icon grid: 824pt rounded square centred in 1024.
    let tile = NSRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s)
    NSColor(red: 0.09, green: 0.09, blue: 0.09, alpha: 1).setFill()
    NSBezierPath(roundedRect: tile, xRadius: 185 * s, yRadius: 185 * s).fill()
    let light = NSColor(red: 0.93, green: 0.93, blue: 0.93, alpha: 1)
    let accent = NSColor(red: 0.90, green: 0.33, blue: 0.24, alpha: 1)
    // Mark: a tall bar and two stacked blocks (the lower one in accent), like the in-app logo.
    light.setFill()
    NSBezierPath(roundedRect: NSRect(x: 300 * s, y: 300 * s, width: 180 * s, height: 424 * s), xRadius: 26 * s, yRadius: 26 * s).fill()
    NSBezierPath(roundedRect: NSRect(x: 544 * s, y: 544 * s, width: 180 * s, height: 180 * s), xRadius: 26 * s, yRadius: 26 * s).fill()
    accent.setFill()
    NSBezierPath(roundedRect: NSRect(x: 544 * s, y: 300 * s, width: 180 * s, height: 180 * s), xRadius: 26 * s, yRadius: 26 * s).fill()
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

for base in [16, 32, 128, 256, 512] {
    try! render(base).write(to: out.appendingPathComponent("icon_\(base)x\(base).png"))
    try! render(base * 2).write(to: out.appendingPathComponent("icon_\(base)x\(base)@2x.png"))
}
