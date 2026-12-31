import Foundation

extension Book {
    func validate() throws {
        let ids = Set(prefs.categories.map(\.id))
        let names = Set(prefs.categories.map { $0.name.lowercased() })
        guard (1...500).contains(ids.count), prefs.rules.count <= 5000, prefs.plans.count <= 1560, ids.count == prefs.categories.count, names.count == ids.count,
              prefs.categories.allSatisfy({ !$0.id.isEmpty && $0.id.count <= 64 && !$0.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && $0.name.count <= 50 && $0.symbol.count <= 80 }),
              ["Light", "Dark", "System"].contains(prefs.appearance),
              prefs.rules.allSatisfy({ !$0.key.isEmpty && $0.key.count <= 120 && ids.contains($0.value) }),
              entries.count <= 100_000, Set(entries.map(\.id)).count == entries.count,
              entries.allSatisfy({ entry in
                  (1...Money.limit).contains(entry.cents) && AU.valid(entry.date) && entry.merchant.count <= 120 &&
                  (entry.category.map { ids.contains($0) } ?? true)
              }),
              receipts.count <= 200, Set(receipts.map(\.id)).count == receipts.count,
              receipts.allSatisfy({ AU.valid($0.date) }) else { throw LedgerError.invalid }
        for (key, plan) in prefs.plans {
            let values = [plan.total, plan.daily, plan.fixed].compactMap { $0 } + Array(plan.limits.values)
            guard key.range(of: #"^(19[7-9][0-9]|20[0-9]{2})-(0[1-9]|1[0-2])$"#, options: .regularExpression) != nil,
                  values.allSatisfy({ (1...Money.limit).contains($0) }),
                  Set(plan.limits.keys).isSubset(of: ids) else { throw LedgerError.invalid }
        }
    }
}
