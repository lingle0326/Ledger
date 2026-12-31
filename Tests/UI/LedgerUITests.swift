import XCTest

final class LedgerUITests: XCTestCase {
    func testNavigationAndManualExpense() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments += ["-isolatedUITest", "-AppleLanguages", "(en)", "-AppleLocale", "en_AU"]
        app.launch()
        let addButton = app.buttons["newTransaction"]
        XCTAssertTrue(addButton.waitForExistence(timeout: 15))
        capture("Empty")
        addButton.tap()
        let amount = app.textFields["amountField"]
        XCTAssertTrue(amount.waitForExistence(timeout: 5))
        amount.tap()
        amount.typeText("580")
        let merchant = app.textFields["merchantField"]
        merchant.tap()
        merchant.typeText("Coles")
        app.buttons["saveTransaction"].tap()
        XCTAssertTrue(app.staticTexts["homeTotal"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["newTransaction"].waitForExistence(timeout: 5))
        capture("Home")
        for tab in ["Transactions", "Insights", "Settings"] {
            app.tabBars.buttons[tab].tap()
            XCTAssertTrue(app.navigationBars[tab].waitForExistence(timeout: 5))
            capture(tab)
        }
    }
    private func capture(_ name: String) {
        let item = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        item.name = name
        item.lifetime = .keepAlways
        add(item)
    }
}
