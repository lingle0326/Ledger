import XCTest
import SwiftData
import AppIntents
@testable import Ledger

final class StoreTests: XCTestCase {
    #if DEBUG
    @MainActor func testIntentPerformInIsolatedStore() async throws {
        let local = Store(configuration: ModelConfiguration(isStoredInMemoryOnly: true))
        Store.testDestination = local
        defer { Store.testDestination = nil }
        _ = try await CheckLedgerIntent().perform()
        XCTAssertTrue(local.book.entries.isEmpty)
        let intent = RecordPaymentIntent()
        intent.amount = "5.60"
        intent.merchant = "SQ * Market Lane Coffee"
        intent.currency = "AUD"
        _ = try await intent.perform()
        _ = try await intent.perform()
        XCTAssertEqual(local.book.entries.count, 2)
        XCTAssertEqual(Report.net(local.book.entries), 560)
        XCTAssertEqual(local.book.receipts.last?.status, .review)
        XCTAssertTrue(local.book.entries.allSatisfy { $0.category == "coffee" })
    }
    #endif

    @MainActor func testIsolatedPersistenceAndReopen() async throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".store")
        let configuration = ModelConfiguration(url: url, cloudKitDatabase: .none)
        var store: Store? = Store(configuration: configuration)
        XCTAssertTrue(store?.ready == true)
        try store?.test()
        XCTAssertTrue(store?.book.entries.isEmpty == true)
        _ = try store?.receive(amount: "A$4.70", merchant: "Market Lane Coffee", currency: "AUD", date: nil)
        _ = try store?.receive(amount: "4.70", merchant: "Market Lane Coffee", currency: nil, date: nil)
        let snapshot = try XCTUnwrap(store?.book)
        XCTAssertEqual(snapshot.entries.count, 2)
        XCTAssertEqual(Report.net(snapshot.entries), 470)
        store = nil
        let reopened = Store(configuration: configuration)
        XCTAssertEqual(reopened.book.entries.count, 2)
        XCTAssertEqual(reopened.book.receipts.count, 3)
        XCTAssertEqual(reopened.book.entries.first?.category, "coffee")
        XCTAssertThrowsError(try reopened.receive(amount: nil, merchant: nil, currency: nil, date: nil))
        XCTAssertEqual(reopened.book.receipts.last?.status, .missing)
        XCTAssertThrowsError(try reopened.commit { $0.entries[0].cents = 0 })
        XCTAssertEqual(Report.net(reopened.book.entries), 470)
        try reopened.commit { $0.entries.removeAll() }
        XCTAssertTrue(Store(configuration: configuration).book.entries.isEmpty)
    }

    @MainActor func testManualAndIntentPathShareOneStore() async throws {
        let store = Store(configuration: ModelConfiguration(isStoredInMemoryOnly: true))
        let manual = Entry(date: Date(), cents: 456, merchant: "Bike", method: .cash)
        try store.commit { try $0.save(manual, replacing: nil, remember: false) }
        _ = try store.receive(amount: "2.80", merchant: "Uber Trip", currency: nil, date: nil)
        XCTAssertEqual(Report.net(store.book.entries), 736)
        XCTAssertEqual(store.book.entries.filter { $0.origin == .shortcut }.count, 1)
        try store.commit { try $0.remove(manual) }
        XCTAssertEqual(Report.net(store.book.entries), 280)
    }
}
