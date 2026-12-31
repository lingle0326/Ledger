import AppIntents
import Foundation

struct RecordPaymentIntent: AppIntent {
    static var title: LocalizedStringResource = "Record Apple Pay Expense"
    static var description = IntentDescription("Save one AUD expense to Ledger. Map Amount from the transaction input.")
    static var openAppWhenRun: Bool = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    @Parameter(title: "Amount") var amount: String?
    @Parameter(title: "Merchant") var merchant: String?
    @Parameter(title: "Currency code") var currency: String?
    @Parameter(title: "Transaction date") var transactionDate: Date?

    @MainActor func perform() async throws -> some IntentResult & ReturnsValue<String> {
        let status = try Store.forIntent.receive(amount: amount, merchant: merchant, currency: currency, date: transactionDate)
        return .result(value: status.rawValue)
    }
}

struct CheckLedgerIntent: AppIntent {
    static var title: LocalizedStringResource = "Test Ledger Connection"
    static var openAppWhenRun: Bool = false
    @MainActor func perform() async throws -> some IntentResult & ReturnsValue<String> {
        try Store.forIntent.test()
        return .result(value: "Ledger saved a test receipt. No expense was added.")
    }
}
