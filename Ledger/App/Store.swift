import Foundation
import SwiftData
import Combine

// V1 keys and per-entry Codable payloads. Migrate old keys explicitly before changing required fields.
@Model final class LedgerRow {
    @Attribute(.unique) var key: String
    var payload: Data
    init(key: String, payload: Data) {
        self.key = key
        self.payload = payload
    }
}

@MainActor final class Store: ObservableObject {
    static let shared = Store()
    #if DEBUG
    static var testDestination: Store?
    #endif
    static var forIntent: Store {
        #if DEBUG
        if let testDestination { return testDestination }
        #endif
        return shared
    }
    @Published private(set) var book = Book()
    @Published private(set) var ready = false
    @Published private(set) var failedAt: Date?
    @Published var message: String?
    private var context: ModelContext?
    private var rows: [String: LedgerRow] = [:]
    private let failureKey = "ledger.lastWriteFailure"
    private let config: ModelConfiguration

    init(configuration: ModelConfiguration = ModelConfiguration(cloudKitDatabase: .none)) {
        config = configuration
        failedAt = UserDefaults.standard.object(forKey: failureKey) as? Date
        load()
    }

    func load() {
        do {
            let container = try ModelContainer(for: LedgerRow.self, configurations: config)
            let context = ModelContext(container)
            context.autosaveEnabled = false
            let decoder = JSONDecoder()
            var data = Book()
            var records: [String: LedgerRow] = [:]
            for row in try context.fetch(FetchDescriptor<LedgerRow>()) {
                guard records[row.key] == nil else { throw LedgerError.invalid }
                records[row.key] = row
                switch row.key {
                case "settings.v1": data.prefs = try decoder.decode(Preferences.self, from: row.payload)
                case "receipts.v1": data.receipts = try decoder.decode([Receipt].self, from: row.payload)
                default:
                    let entry = try decoder.decode(Entry.self, from: row.payload)
                    guard row.key == entry.id.uuidString else { throw LedgerError.invalid }
                    data.entries.append(entry)
                }
            }
            try data.validate()
            self.context = context
            rows = records
            data.entries.sort { $0.date > $1.date }
            book = data
            ready = true
        } catch {
            ready = false
            markFailure()
        }
    }

    private func markFailure() {
        failedAt = Date()
        UserDefaults.standard.set(failedAt, forKey: failureKey)
    }

    // App Intents are in the main target. All mutations run serially without a suspension point.
    func commit(_ change: (inout Book) throws -> Void) throws {
        if !ready { load() }
        guard ready, let context else { markFailure(); throw LedgerError.storage }
        var next = book
        try change(&next)
        next.receipts = Array(next.receipts.sorted { $0.date < $1.date }.suffix(200))
        try next.validate()
        next.entries.sort { $0.date > $1.date }
        var updated = rows
        let encoder = JSONEncoder()
        func put(_ key: String, _ data: Data) {
            if let row = updated[key] { row.payload = data }
            else {
                let row = LedgerRow(key: key, payload: data)
                context.insert(row)
                updated[key] = row
            }
        }
        do {
            var old = Dictionary(uniqueKeysWithValues: book.entries.map { ($0.id, $0) })
            for entry in next.entries {
                let previous = old.removeValue(forKey: entry.id)
                guard previous != entry else { continue }
                put(entry.id.uuidString, try encoder.encode(entry))
            }
            for id in old.keys {
                if let row = updated.removeValue(forKey: id.uuidString) { context.delete(row) }
            }
            if book.prefs != next.prefs || rows["settings.v1"] == nil {
                put("settings.v1", try encoder.encode(next.prefs))
            }
            if book.receipts != next.receipts { put("receipts.v1", try encoder.encode(next.receipts)) }
            try context.save()
            rows = updated
            book = next
        } catch {
            context.rollback()
            markFailure()
            throw LedgerError.storage
        }
    }

    @discardableResult
    func edit(_ change: (inout Book) throws -> Void) -> Bool {
        do { try commit(change); return true }
        catch { message = error.localizedDescription; return false }
    }

    func test() throws {
        try commit { $0.receipts.append(Receipt(status: .test)) }
    }

    func receive(amount: String?, merchant: String?, currency: String?, date: Date?) throws -> Receipt.Status {
        var result = Receipt.Status.missing
        try commit { result = $0.capture(amount: amount, merchant: merchant, currency: currency, date: date) }
        if result == .missing { throw LedgerError.amount }
        if result == .unsupported { throw LedgerError.currency }
        return result
    }
}
