import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var store: Store
    var body: some View {
        Form {
            Section("Spending") {
                NavigationLink { BudgetEditor(month: AU.month(Date())) } label: { Label("Monthly budget", systemImage: "target") }
                NavigationLink { CategoryList() } label: { Label("Categories", systemImage: "tag") }
                NavigationLink { RulesView() } label: { Label("Merchant rules", systemImage: "arrow.triangle.branch") }
            }
            Section("Apple Pay") {
                NavigationLink { AutomationView() } label: {
                    Label("Setup & diagnostics", systemImage: "wave.3.right")
                }
                if let last = store.book.receipts.last {
                    LabeledContent("Last action", value: last.status.rawValue)
                }
            }
            Section("Data") {
                NavigationLink { TransferView() } label: { Label("Export, backup & restore", systemImage: "externaldrive") }
            }
            Section {
                Toggle("Cover app switcher", isOn: setting(\.cover))
                Toggle("Hide amounts in summaries", isOn: setting(\.mask))
                Picker("Appearance", selection: setting(\.appearance)) {
                    ForEach(["System", "Light", "Dark"], id: \.self) { Text($0).tag($0) }
                }
            } header: { Text("Privacy & display") } footer: {
                Text("Local storage only. Transaction editors and exported files show amounts. Ledger does not read Wallet history.")
            }
            Section {
                LabeledContent("Currency", value: "AUD")
                LabeledContent("Time zone", value: "Melbourne")
            }
        }.ledgerList().navigationTitle("Settings")
    }
    private func setting<Value>(_ key: WritableKeyPath<Preferences, Value>) -> Binding<Value> {
        Binding(get: { store.book.prefs[keyPath: key] }, set: { new in
            store.edit { $0.prefs[keyPath: key] = new }
        })
    }
}

struct BudgetEditor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    let month: Date
    @State private var total = ""
    @State private var fixed = ""
    @State private var daily = ""
    @State private var limits: [String: String] = [:]
    @State private var loaded = false
    var body: some View {
        Form {
            Section {
                currencyField("Monthly total", $total)
                currencyField("Fixed", $fixed)
                currencyField("Everyday", $daily)
            } header: { Text(AU.format(month, "MMMM yyyy") + " · AUD") } footer: {
                Text("Each limit is independent. Leave blank to disable. Applies from this month until your next saved budget.")
            }
            Section("Optional category limits") {
                ForEach(store.book.prefs.categories) { group in
                    currencyField(group.name, Binding(get: { limits[group.id] ?? "" }, set: { limits[group.id] = $0 }))
                }
            }
        }
        .ledgerList().navigationTitle("Budget")
        .onAppear {
            guard !loaded else { return }
            let plan = store.book.prefs.plan(month)
            total = Money.input(plan.total)
            fixed = Money.input(plan.fixed)
            daily = Money.input(plan.daily)
            limits = plan.limits.mapValues { Money.input($0) }
            loaded = true
        }
        .toolbar { Button("Save") { save() } }
    }

    private func currencyField(_ label: String, _ value: Binding<String>) -> some View {
        LabeledContent(label) {
            TextField("Off", text: value).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                .accessibilityLabel(label)
        }
    }
    private func save() {
        func parse(_ value: String) throws -> Cents? {
            if value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return nil }
            return try Money.parse(value)
        }
        if store.edit({ data in
            let budget = try Plan(total: parse(total), fixed: parse(fixed), daily: parse(daily),
                                  limits: limits.compactMapValues(parse))
            data.prefs.plans[AU.key(month)] = budget
        }) { dismiss() }
    }
}

struct CategoryList: View {
    @EnvironmentObject private var store: Store
    var body: some View {
        List {
            Section {
                ForEach(store.book.prefs.categories) { group in
                    NavigationLink { CategoryEditor(item: group) } label: {
                        HStack {
                            Label(group.name, systemImage: group.symbol)
                            Spacer()
                            if group.hidden { Image(systemName: "eye.slash").accessibilityLabel("Hidden") }
                            if group.fixed { Text("Fixed").font(.caption).foregroundStyle(.secondary) }
                        }
                    }
                }.onMove { from, to in
                    store.edit { $0.prefs.categories.move(fromOffsets: from, toOffset: to) }
                }
            } footer: { Text("Hidden categories remain on existing transactions. Use Edit to reorder.") }
            NavigationLink("Add category") { CategoryEditor(item: Grouping(id: UUID().uuidString, name: "")) }
        }.ledgerList().navigationTitle("Categories").toolbar { EditButton() }
    }
}

struct CategoryEditor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    @State var item: Grouping
    var body: some View {
        Form {
            TextField("Category name", text: $item.name)
            Toggle("Fixed by default", isOn: $item.fixed)
            Toggle("Hidden", isOn: $item.hidden)
        }.ledgerList().navigationTitle("Category").toolbar {
            Button("Save") {
                var copy = item
                copy.name = copy.name.trimmingCharacters(in: .whitespacesAndNewlines)
                if store.edit({ book in
                    guard !copy.name.isEmpty, !book.prefs.categories.contains(where: {
                        $0.id != copy.id && $0.name.lowercased() == copy.name.lowercased()
                    }) else { throw LedgerError.name }
                    if let i = book.prefs.categories.firstIndex(where: { $0.id == copy.id }) {
                        book.prefs.categories[i] = copy
                    } else { book.prefs.categories.append(copy) }
                }) { dismiss() }
            }
        }
    }
}

struct RulesView: View {
    @EnvironmentObject private var store: Store
    @State private var merchant = ""
    @State private var group = ""
    var body: some View {
        Form {
            Section {
                TextField("Merchant prefix", text: $merchant)
                Picker("Category", selection: $group) {
                    Text("Choose").tag("")
                    ForEach(store.book.prefs.categories.filter { !$0.hidden }) { Text($0.name).tag($0.id) }
                }
                Button("Save rule") {
                    let key = Merchant.key(merchant)
                    if store.edit({ $0.prefs.rules[key] = group }) { merchant = ""; group = "" }
                }.disabled(group.isEmpty || Merchant.key(merchant).isEmpty)
            } footer: {
                Text("Matches complete words at the start of a merchant name. Your longest matching rule takes priority. Saving the same prefix replaces its rule.")
            }
            Section("Your rules") {
                let keys = store.book.prefs.rules.keys.sorted()
                if keys.isEmpty { Text("No custom rules").foregroundStyle(.secondary) }
                ForEach(keys, id: \.self) { key in
                    Button {
                        merchant = key
                        group = store.book.prefs.rules[key] ?? ""
                    } label: {
                        LabeledContent(key, value: store.book.prefs.group(store.book.prefs.rules[key])?.name ?? "")
                    }
                }.onDelete { offsets in
                    store.edit { book in
                        for i in offsets { book.prefs.rules.removeValue(forKey: keys[i]) }
                    }
                }
            }
            Section("Built-in matches") {
                ForEach(Merchant.aliases.keys.sorted(), id: \.self) { key in
                    if let category = store.book.prefs.group(Merchant.aliases[key]), !category.hidden {
                        LabeledContent(key, value: category.name)
                    }
                }
            }
        }.ledgerList().navigationTitle("Merchant rules")
    }
}

struct AutomationView: View {
    @EnvironmentObject private var store: Store
    var body: some View {
        List {
            Section("On your iPhone") {
                Text("1. In Shortcuts, open Automation and create a Transaction automation. Choose the cards you tap in Australia.")
                Text("2. Select Run Immediately if available. Add Record Apple Pay Expense from Ledger.")
                Text("3. Tap Amount and select the transaction input’s Amount property. Map Merchant if offered. Never pass the whole Wallet object.")
                Text("4. Map the date and currency code only if available. Otherwise Ledger uses the time of import and AUD. Leave optional fields empty, not Ask Each Time.")
                Text("5. After your next normal tap, compare the receipt, time and amount here. If Amount is unavailable, add the transaction manually.")
                Link("Apple’s transaction trigger guide", destination: URL(string: "https://support.apple.com/guide/shortcuts/apd65c67538a/ios")!)
            }
            Section {
                Button("Test local storage") {
                    do { try store.test() } catch { store.message = error.localizedDescription }
                }
            } header: { Text("Connection test") } footer: {
                Text("To test Shortcuts, run Test Ledger Connection there. Both tests create a receipt without spending. Neither confirms a Wallet tap.")
            }
            Section {
                if let failed = store.failedAt {
                    Label("Last storage failure · \(AU.format(failed, "d MMM HH:mm"))", systemImage: "exclamationmark.triangle")
                        .foregroundStyle(Color.clay)
                }
                if store.book.receipts.isEmpty { Text("No actions received yet").foregroundStyle(.secondary) }
                ForEach(store.book.receipts.reversed()) { event in
                    LabeledContent(event.status.rawValue, value: AU.format(event.date, "d MMM HH:mm:ss")).font(.subheadline)
                }
            } header: { Text("Recent actions") } footer: {
                Text("Missing receipt? Check that the automation is enabled, the card is selected and the phone has been unlocked after restarting. Check Amount mapping for invalid entries. Add missed expenses and refunds manually. Only calls that reach Ledger can be diagnosed.")
            }
        }.ledgerList().navigationTitle("Apple Pay").navigationBarTitleDisplayMode(.inline)
    }
}
