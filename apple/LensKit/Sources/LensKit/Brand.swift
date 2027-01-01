import SwiftUI

/// The state of things, with the brand's color for it.
public enum Health: Sendable {
    case unknown, healthy, warning, critical

    public var color: Color {
        switch self {
        case .unknown: .lens(0x64748B, dark: 0x94A3B8)
        case .healthy: .lens(0x22C55E)
        case .warning: .lens(0xF97316)
        case .critical: .lens(0xE63946)
        }
    }
}

extension Color {
    /// A brand color, and its dark version where it has one. The watch is always dark.
    public static func lens(_ light: UInt32, dark: UInt32? = nil) -> Color {
        let rgb = { (v: UInt32) in (Double(v >> 16 & 255) / 255, Double(v >> 8 & 255) / 255, Double(v & 255) / 255) }
        let (l, d) = (rgb(light), rgb(dark ?? light))
        #if os(iOS)
        return Color(uiColor: UIColor { t in
            let c = t.userInterfaceStyle == .dark ? d : l
            return UIColor(red: c.0, green: c.1, blue: c.2, alpha: 1)
        })
        #elseif os(watchOS)
        return Color(red: d.0, green: d.1, blue: d.2)
        #else
        return Color(red: l.0, green: l.1, blue: l.2)
        #endif
    }

    public static let lensBlue = lens(0x2563EB, dark: 0x5B8DEF)
    /// Dark enough to read as text on a light ground.
    public static let lensError = lens(0xC1121F, dark: 0xFF6B74)
    public static let lensWarn = lens(0xC2410C, dark: 0xFB923C)
    public static let lensOK = lens(0x157338, dark: 0x4ADE80)
}

/// The six aperture blades, in a 100 x 100 box: the same numbers as the dashboard's logo.
struct Blades: Shape {
    private static let blades: [(CGPoint, CGPoint, CGPoint)] = [
        (.init(x: 39.36, y: 23.5), .init(x: 90.02, y: 23.5), .init(x: 51.76, y: 2.03)),
        (.init(x: 67.63, y: 27.54), .init(x: 92.96, y: 71.41), .init(x: 92.42, y: 27.54)),
        (.init(x: 78.27, y: 54.03), .init(x: 52.93, y: 97.91), .init(x: 90.66, y: 75.5)),
        (.init(x: 60.64, y: 76.5), .init(x: 9.98, y: 76.5), .init(x: 48.24, y: 97.97)),
        (.init(x: 32.37, y: 72.46), .init(x: 7.04, y: 28.59), .init(x: 7.58, y: 72.46)),
        (.init(x: 21.73, y: 45.97), .init(x: 47.07, y: 2.09), .init(x: 9.34, y: 24.5)),
    ]

    func path(in rect: CGRect) -> Path {
        let angle = { (p: CGPoint) in Angle(radians: atan2(p.y - 50, p.x - 50)) }
        var path = Path()
        for (tip, from, to) in Self.blades {
            path.move(to: tip)
            path.addLine(to: from)
            path.addArc(center: .init(x: 50, y: 50), radius: 48, startAngle: angle(from), endAngle: angle(to), clockwise: true)
            path.closeSubpath()
        }
        let side = min(rect.width, rect.height)
        return path.applying(.init(translationX: rect.midX - side / 2, y: rect.midY - side / 2).scaledBy(x: side / 100, y: side / 100))
    }
}

/// The aperture mark. Its center shows health; without one it is the brand's blue.
public struct LensMark: View {
    let health: Health?
    public init(health: Health? = nil) { self.health = health }

    public var body: some View {
        GeometryReader { g in
            let side = min(g.size.width, g.size.height)
            ZStack {
                Blades().fill(Color.lens(0x1F1F1F, dark: 0xF5F5F5))
                Circle().fill(health?.color ?? .lensBlue).frame(width: side * 0.336, height: side * 0.336)
            }
            .frame(width: g.size.width, height: g.size.height)
        }
        .aspectRatio(1, contentMode: .fit)
        .animation(.default, value: health)
        .accessibilityHidden(true)
    }
}
