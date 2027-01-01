// Draws the app icons from the dashboard's logo: swift apple/scripts/make-icons.swift (from the repo root)
import AppKit

let blades = "M39.36 23.5L90.02 23.5A48 48 0 0 0 51.76 2.03ZM67.63 27.54L92.96 71.41A48 48 0 0 0 92.42 27.54ZM78.27 54.03L52.93 97.91A48 48 0 0 0 90.66 75.5ZM60.64 76.5L9.98 76.5A48 48 0 0 0 48.24 97.97ZM32.37 72.46L7.04 28.59A48 48 0 0 0 7.58 72.46ZM21.73 45.97L47.07 2.09A48 48 0 0 0 9.34 24.5Z"

/// The mark at 62% of a full square: the system rounds the corners. Opaque, as the App Store wants.
func draw(_ path: String, ground: String, blade: String, dot: String) throws {
    let svg = "<svg xmlns='http://www.w3.org/2000/svg' width='1024' height='1024' viewBox='0 0 1024 1024'><rect width='1024' height='1024' fill='\(ground)'/><g transform='translate(194.56 194.56) scale(6.3488)'><path fill='\(blade)' d='\(blades)'/><circle cx='50' cy='50' r='16.8' fill='\(dot)'/></g></svg>"
    guard let image = NSImage(data: Data(svg.utf8)),
          let c = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { fatalError("could not draw \(path)") }
    NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
    image.draw(in: NSRect(x: 0, y: 0, width: 1024, height: 1024))
    try NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

let phone = "apple/WizeLens/Assets.xcassets/AppIcon.appiconset"
try draw("\(phone)/light.png", ground: "#ffffff", blade: "#1f1f1f", dot: "#2563eb")
try draw("\(phone)/dark.png", ground: "#1f1f1f", blade: "#ffffff", dot: "#5b8def")
try draw("\(phone)/tinted.png", ground: "#000000", blade: "#ffffff", dot: "#9a9a9a")
try draw("apple/WizeLensWatch/Assets.xcassets/AppIcon.appiconset/watch.png", ground: "#1f1f1f", blade: "#ffffff", dot: "#5b8def")
