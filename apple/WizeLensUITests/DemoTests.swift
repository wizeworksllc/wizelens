import XCTest

/// The whole way through a real cloud: start `node apple/scripts/demo-cloud.mjs` first. It makes the account used here.
final class DemoTests: XCTestCase {
    @MainActor private var app: XCUIApplication { XCUIApplication() }

    override func setUp() { continueAfterFailure = false }

    @MainActor
    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        (a.name, a.lifetime) = (name, .keepAlways)
        add(a)
    }

    @MainActor
    private func signIn() {
        let app = XCUIApplication()
        app.launchArguments = ["-resetSession", "-server", ProcessInfo.processInfo.environment["DEMO_CLOUD"] ?? "http://localhost:5977"]
        app.launch()
        XCTAssertTrue(app.buttons["Sign in"].waitForExistence(timeout: 20))
        shot("01-sign-in")
        app.buttons["Sign in"].tap()
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if springboard.buttons["Continue"].waitForExistence(timeout: 8) { springboard.buttons["Continue"].tap() }
        let web = app.webViews
        let go = web.buttons["Continue"]
        if web.textFields["Email"].waitForExistence(timeout: 20) {
            web.textFields["Email"].tap()
            // On iPhone the keyboard covers the password field, and XCUITest looks for it where it was before the page scrolled: go there by Tab.
            let phone = UIDevice.current.userInterfaceIdiom == .phone
            web.textFields["Email"].typeText("demo@wizelens.test" + (phone ? "\t" : ""))
            if !phone { web.secureTextFields["Password"].tap() }
            shot("01b-web-sign-in")
            web.secureTextFields["Password"].typeText("demo-lantern-orchard\n")
            // iOS offers to save the password.
            // A tap while the sheet still slides in does nothing, so try until it is gone.
            let no = app.buttons["Not Now"]
            if no.waitForExistence(timeout: 6) {
                for _ in 1...5 where no.exists { no.tap(); _ = no.waitForNonExistence(timeout: 2) }
            }
        }
        XCTAssertTrue(go.waitForExistence(timeout: 20))
        shot("02-approve")
        go.tap()
    }

    @MainActor
    private func tab(_ name: String) {
        let b = app.tabBars.buttons[name].exists ? app.tabBars.buttons[name] : app.buttons[name].firstMatch
        b.tap()
    }

    @MainActor
    func testSignInLookAroundAndAcknowledge() {
        signIn()
        XCTAssertTrue(app.staticTexts["Needs you"].waitForExistence(timeout: 20))
        shot("03-home")
        tab("Problems")
        sleep(2)
        shot("04-problems")
        tab("Uptime")
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Partner API'")).firstMatch.waitForExistence(timeout: 10))
        shot("05-uptime")
        tab("Errors")
        let error = app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'PaymentDeclinedError'")).firstMatch
        XCTAssertTrue(error.waitForExistence(timeout: 10))
        error.tap()
        XCTAssertTrue(app.buttons["Resolve"].waitForExistence(timeout: 10))
        shot("06-error")
        tab("Alerts")
        let alert = app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Checkout errors'")).firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10))
        alert.tap()
        let ack = app.buttons["Acknowledge"]
        XCTAssertTrue(ack.waitForExistence(timeout: 10))
        shot("07-alert")
        ack.tap()
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Acknowledged by'")).firstMatch.waitForExistence(timeout: 10))
        shot("08-acknowledged")
    }

    /// Needs a demo cloud started with SIMULATOR=<this simulator>. Waits for a real notice and follows it.
    @MainActor
    func testNoticesArriveAndOpenTheirAlert() throws {
        signIn()
        XCTAssertTrue(app.staticTexts["Needs you"].waitForExistence(timeout: 20))
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let on = app.buttons["Turn on notifications"]
        // The offer shows only until iOS asked once on this simulator.
        if on.waitForExistence(timeout: 5) {
            shot("10-offer")
            on.tap()
            XCTAssertTrue(springboard.buttons["Allow"].waitForExistence(timeout: 10))
            springboard.buttons["Allow"].tap()
        }
        app.buttons["Settings"].tap()
        try XCTSkipUnless(app.buttons["Send a test"].waitForExistence(timeout: 20), "This demo cloud sends no notices.")
        shot("11-settings")
        app.buttons["Send a test"].tap()
        let banner = springboard.otherElements.containing(NSPredicate(format: "label CONTAINS 'Checkout errors'")).firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: 40))
        shot("12-banner")
        springboard.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Checkout errors'")).firstMatch.tap()
        XCTAssertTrue(app.buttons["Mute"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["Send a test"].exists)
        shot("13-opened")
    }
}
