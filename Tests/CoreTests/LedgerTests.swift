import XCTest
import Foundation
@testable import LedgerCore

final class EngineTests: XCTestCase {
    private func date(_ year: Int, _ month: Int, _ day: Int, _ hour: Int = 12) -> Date {
        AU.calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour))!
    }

    func testExactMoney() throws {
        XCTAssertEqual(try Money.parse("0.10") + Money.parse("$0.20"), 30)
        XCTAssertEqual(try Money.parse("AUD 1,200.4"), 120040)
        XCTAssertEqual(try Money.parse("A$999,999,999.99"), Money.limit)
        for invalid in ["", "1.234", "USD 12", "1e6", "1,2", "-1", "0", "0.00", "1,000,000,000", "NaN", "+45"] {
            XCTAssertThrowsError(try Money.parse(invalid), invalid)
        }
        for cents: Cents in [1, 10, 100, 109, 168888, Money.limit] {
            XCTAssertEqual(try Money.parse(Money.input(cents)), cents)
        }
    }

    func testRulesAndLearning() throws {
        var b = Book()
        XCTAssertEqual(Merchant.match("SQ *Market Lane Coffee #112", b.prefs)?.id, "coffee")
        XCTAssertEqual(Merchant.match("PAYPAL * Uber Eats VIC", b.prefs)?.id, "dining")
        XCTAssertEqual(Merchant.match("Uber Trip", b.prefs)?.id, "transport")
        XCTAssertNil(Merchant.match("Coleslaw", b.prefs))
        XCTAssertNil(Merchant.match("?", b.prefs))
        XCTAssertFalse(Merchant.clean("Store 1234 5678 9012 3456").contains("1234"))
        b.capture(amount: "6.50", merchant: "SQ * Local Beans 025", currency: nil, date: nil)
        var entry = try XCTUnwrap(b.entries.first)
        XCTAssertNil(entry.category)
        let old = entry
        entry.category = "coffee"
        try b.save(entry, replacing: old, remember: true)
        XCTAssertEqual(Merchant.match("Local Beans 322", b.prefs)?.id, "coffee")
        b.prefs.categories[0].hidden = true
        XCTAssertNil(Merchant.match("Local Beans", b.prefs))
        XCTAssertEqual(b.entries[0].category, "coffee")
    }

    func testMissingAndForeignDoNotCreateExpenses() {
        var b = Book()
        XCTAssertEqual(b.capture(amount: nil, merchant: "Store", currency: nil, date: nil), .missing)
        XCTAssertEqual(b.capture(amount: "5", merchant: nil, currency: "USD", date: nil), .unsupported)
        XCTAssertTrue(b.entries.isEmpty)
        XCTAssertEqual(b.receipts.count, 2)
        XCTAssertEqual(b.capture(amount: "3.80", merchant: nil, currency: nil, date: nil), .saved)
        XCTAssertNil(b.entries.first?.category)
        XCTAssertEqual(b.entries.first?.origin, .shortcut)
    }

    func testDuplicateWindowAndApproval() throws {
        var b = Book()
        let t = date(2026, 11, 18)
        for seconds in [0, 120, 121] {
            let result = b.capture(amount: "5", merchant: "Coles", currency: "aud", date: nil,
                                   now: t.addingTimeInterval(Double(seconds)))
            XCTAssertEqual(result, seconds == 120 ? .review : .saved)
        }
        XCTAssertEqual(Report.net(b.entries), 1000)
        let old = b.entries[1]
        var approved = old
        approved.review = false
        try b.save(approved, replacing: old, remember: false)
        XCTAssertEqual(Report.net(b.entries), 1500)
        try b.remove(approved)
        XCTAssertEqual(Report.net(b.entries), 1000)
        XCTAssertThrowsError(try b.remove(approved))
    }

    func testCalendarAndRefunds() {
        let t = date(2024, 2, 10)
        var b = Book()
        b.entries = [
            Entry(date: t, cents: 100000, merchant: "Rent", fixed: true),
            Entry(date: t, cents: 10500, merchant: "Coles"),
            Entry(date: t, cents: 500, merchant: "Coles", kind: .refund),
            Entry(date: t, cents: 1000000, merchant: "Income", kind: .income),
            Entry(date: date(2024, 1, 10), cents: 300, merchant: "Earlier"),
            Entry(date: date(2024, 1, 11), cents: 400, merchant: "Later"),
            Entry(date: date(2024, 3, 1), cents: 400, merchant: "March")
        ]
        let r = Report(b, month: t, now: t)
        XCTAssertEqual(r.days, 29)
        XCTAssertEqual(r.total, 110000)
        XCTAssertEqual(r.previous, 300)
        XCTAssertEqual(r.average, 1000)
        XCTAssertEqual(r.forecast, 129000)
        XCTAssertEqual(Report(b, month: t, now: date(2024, 3, 1)).forecast, 110000)
        XCTAssertEqual(r.points(.week, book: b, now: t).reduce(0) { $0 + $1.cents }, r.total)
        XCTAssertEqual(r.points(.day, book: b, now: t).count, 10)
        XCTAssertEqual(r.points(.month, book: b, now: t).last?.cents, 110000)
    }

    func testDSTAndYearBoundary() {
        let spring = AU.day(date(2026, 10, 4))
        XCTAssertEqual(AU.add(.day, 1, spring).timeIntervalSince(spring), 23 * 3600)
        let autumn = AU.day(date(2026, 4, 5))
        XCTAssertEqual(AU.add(.day, 1, autumn).timeIntervalSince(autumn), 25 * 3600)
        let t = date(2027, 1, 1)
        var b = Book()
        b.entries = [Entry(date: t, cents: 49, merchant: "Refund", kind: .refund)]
        let r = Report(b, month: t, now: t)
        XCTAssertEqual(r.forecast, -49)
        XCTAssertEqual(AU.key(AU.add(.month, -1, t)), "2026-12")
        XCTAssertNil(Report(Book(), month: t, now: t).forecast)
    }

    func testBudgetsAndRounding() {
        var prefs = Preferences()
        let p = Plan(total: 10000, fixed: 6000, daily: 4000, limits: ["coffee": 500])
        prefs.plans["2026-12"] = p
        prefs.plans["2027-02"] = Plan()
        XCTAssertNil(prefs.plan(date(2026, 11, 30)).total)
        XCTAssertEqual(prefs.plan(date(2027, 1, 2)), p)
        XCTAssertNil(prefs.plan(date(2027, 2, 1)).total)
        XCTAssertEqual(Report.divide(-1, by: 2), -1)
        XCTAssertEqual(Report.divide(7, by: 2), 4)
    }

    func testArchiveRoundTripAndConflict() throws {
        var b = Book()
        b.capture(amount: "1.25", merchant: "=test,\"a\"", currency: nil, date: nil)
        b.prefs.plans["2026-12"] = Plan(total: 123)
        let data = try Archive.encode(b)
        let copy = try Archive.read(data)
        XCTAssertEqual(b, copy)
        let csv = String(decoding: Archive.csv(b), as: UTF8.self)
        XCTAssertTrue(csv.contains("'=test,\"\"a\"\""))
        XCTAssertThrowsError(try Archive.read(Data("{}".utf8)))
        var duplicate = b
        duplicate.entries += b.entries
        XCTAssertThrowsError(try duplicate.validate())
        var invalid = b
        invalid.entries[0].category = "missing"
        XCTAssertThrowsError(try invalid.validate())
        invalid = b
        invalid.entries[0].cents = -5
        XCTAssertThrowsError(try invalid.validate())
        b.capture(amount: "3", merchant: "New", currency: nil, date: nil)
        XCTAssertThrowsError(try b.restore(copy, expected: copy))
        XCTAssertEqual(b.entries.count, 2)
        let snapshot = b
        try b.restore(copy, expected: snapshot)
        XCTAssertEqual(b, copy)
    }
}
