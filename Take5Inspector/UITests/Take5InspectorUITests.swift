import XCTest

/// Major workflows through the simulated Take 5. Launch argument -uiTesting gives an in-memory library and the welcome screen.
final class Take5InspectorUITests: XCTestCase {
    var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-uiTesting"]
        app.launch()
    }

    func testDemoCaptureSaveAndCompare() {
        app.buttons["exploreDemo"].tap()
        XCTAssertTrue(app.navigationBars["Synth Saw Bass"].waitForExistence(timeout: 10))
        XCTAssertTrue(element(containing: "Simulated Take 5, not hardware").exists)

        app.buttons["saveSnapshot"].tap()
        app.buttons["capturePatch"].tap()
        XCTAssertTrue(app.buttons["saveSnapshot"].waitForExistence(timeout: 10))
        app.buttons["saveSnapshot"].tap()

        app.buttons["Library"].tap()
        XCTAssertTrue(app.staticTexts["Synth Saw Bass"].firstMatch.waitForExistence(timeout: 5))
        app.buttons["Compare"].tap()
        let rows = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Synth Saw Bass"))
        XCTAssertEqual(rows.count, 2)
        rows.element(boundBy: 0).tap()
        rows.element(boundBy: 1).tap()
        XCTAssertTrue(app.buttons["compareSelected"].waitForExistence(timeout: 5))
        app.buttons["compareSelected"].tap()
        XCTAssertTrue(app.navigationBars["Compare"].waitForExistence(timeout: 5))
        XCTAssertTrue(element(containing: "0 parameters, 0 routes, 0 bytes differ").waitForExistence(timeout: 5))
    }

    func testAllParametersAndSearch() {
        app.buttons["exploreDemo"].tap()
        XCTAssertTrue(app.navigationBars["Synth Saw Bass"].waitForExistence(timeout: 10))
        app.buttons["All Parameters"].tap()
        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.tap()
        search.typeText("delay")
        XCTAssertTrue(app.staticTexts["Env 1 Delay"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["— unmapped"].firstMatch.exists)
    }

    func testMIDIDiagnosticsShowsTraffic() {
        app.buttons["exploreDemo"].tap()
        XCTAssertTrue(app.navigationBars["Synth Saw Bass"].waitForExistence(timeout: 10))
        app.buttons["MIDI"].tap()
        XCTAssertTrue(scrollTo(element(containing: "Edit buffer dump, 4693 bytes")))
        XCTAssertTrue(element(containing: "Edit buffer request").exists)
    }

    private func element(containing text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    private func scrollTo(_ e: XCUIElement) -> Bool {
        for _ in 0..<15 {
            if e.exists && e.isHittable { return true }
            app.swipeUp()
        }
        return e.exists
    }
}
