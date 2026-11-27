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

        // Load another program on the simulated Take 5, capture it and save it.
        app.buttons["MIDI"].tap()
        let programPicker = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Program")).firstMatch
        XCTAssertTrue(scrollTo(programPicker))
        programPicker.tap()
        app.buttons["Synth Glass Pad"].firstMatch.tap()
        app.buttons["Patch"].firstMatch.tap()
        app.buttons["capturePatch"].tap()
        XCTAssertTrue(app.navigationBars["Synth Glass Pad"].waitForExistence(timeout: 10))
        app.buttons["saveSnapshot"].tap()

        app.buttons["Library"].tap()
        app.buttons["Compare"].tap()
        let rows = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Synth "))
        XCTAssertTrue(rows.element(boundBy: 1).waitForExistence(timeout: 5))
        XCTAssertEqual(rows.count, 2)
        rows.element(boundBy: 0).tap()
        rows.element(boundBy: 1).tap()
        XCTAssertTrue(app.buttons["compareSelected"].waitForExistence(timeout: 5))
        app.buttons["compareSelected"].tap()
        XCTAssertTrue(app.navigationBars["Compare"].waitForExistence(timeout: 5))
        let summary = element(containing: "bytes differ")
        XCTAssertTrue(summary.waitForExistence(timeout: 5))
        XCTAssertFalse(summary.label.hasPrefix("0 parameters"), summary.label)
        XCTAssertTrue(scrollTo(element(containing: "Cutoff")))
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
