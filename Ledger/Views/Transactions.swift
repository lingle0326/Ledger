import SwiftUI

private enum Filter: String, CaseIterable {
    case all = "All", pending = "Uncategorised", duplicates = "Duplicates"
    case automatic = "Shortcut", manual = "Manual", fixed = "Fixed", everyday = "Everyday"
    case expense = "Expense", income = "Income", refund = "Refund"
    func accepts(_ item: Entry) -> Bool {
        switch self {
        case .all: return true
        case .pending: return item.category == nil
        case .duplicates: return item.review
        case .automatic: return item.origin == .shortcut
        case .manual: return item.origin == .manual
        case .fixed: return item.fixed
        case .everyday: return !item.fixed
        case .expense, .income, .refund: return item.kind.rawValue == rawValue
        }
    }
}

struct Transactions: View {
    @EnvironmentObject private var store: Store
    @State private var month = AU.month(Date())
    @State private var allDates = false
    @State private var query = ""
    @State private var category = ""
    @State private var filter = Filter.all
    @State private var add = false
    @State private var edit: Entry?
    @State private var removing: Entry?

    private var groups: [Date: [Entry]] {
        let end = AU.add(.month, 1, month)
        let matches = store.book.entries.filter { item in
            let text = [item.title, store.book.prefs.group(item.category)?.name ?? "", item.method.rawValue,
                        Money.input(item.cents), item.origin.rawValue].joined(separator: " ")
            return (allDates || (item.date >= month && item.date < end)) &&
                (query.isEmpty || text.localizedCaseInsensitiveContains(query)) &&
                (category.isEmpty || category == item.category) && filter.accepts(item)
        }
        return Dictionary(grouping: matches) { AU.day($0.date) }
    }

    var body: some View {
        let data = groups
        List {
            Section {
                if !allDates { MonthControl(month: $month) }
                HStack {
                    Picker("Filter", selection: $filter) {
                        ForEach(Filter.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }.labelsHidden().accessibilityLabel("Transaction filter")
                    Spacer()
                    Menu {
                        Button("All categories") { category = "" }
                        ForEach(store.book.prefs.categories) { group in
                            Button(group.name) { category = group.id }
                        }
                    } label: { Text(store.book.prefs.group(category)?.name ?? "All categories") }
                }.buttonStyle(.borderless)
                Toggle("Search all months", isOn: $allDates)
                if store.book.entries.contains(where: { $0.review }) && filter != .duplicates {
                    Button("Review possible duplicates") {
                        allDates = true
                        filter = .duplicates
                        query = ""
                        category = ""
                    }
                }
            }
            if data.isEmpty {
                ContentUnavailableView("No transactions", systemImage: "tray", description: Text("Add a transaction or change the filters."))
                    .listRowBackground(Color.clear)
            }
            ForEach(data.keys.sorted(by: >), id: \.self) { day in
                Section(AU.format(day, "EEE, d MMM yyyy")) {
                    ForEach(data[day] ?? []) { item in
                        Button { edit = item } label: { EntryLine(entry: item) }.buttonStyle(.plain)
                            .swipeActions(allowsFullSwipe: false) {
                                Button("Delete", role: .destructive) { removing = item }
                            }
                    }
                }
            }
        }
        .ledgerList().navigationTitle("Transactions").searchable(text: $query, prompt: "Merchant, category or amount")
        .toolbar {
            Button { add = true } label: { Label("Add transaction", systemImage: "plus.circle.fill") }
        }
        .sheet(isPresented: $add) { EntryEditor() }
        .sheet(item: $edit) { EntryEditor(entry: $0) }
        .confirmationDialog("Delete this transaction?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible, presenting: removing) { row in
            Button("Delete", role: .destructive) { store.edit { try $0.remove(row) } }
        }
    }
}

struct EntryEditor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    private let original: Entry?
    @State private var row: Entry
    @State private var amount: String
    @State private var learn = false
    @State private var customised = false
    @State private var error = ""
    @State private var deleting = false

    init(entry: Entry? = nil) {
        original = entry
        _row = State(initialValue: entry ?? Entry(date: Date(), cents: 0, merchant: "", method: .card))
        _amount = State(initialValue: Money.input(entry?.cents))
    }

    var body: some View {
        NavigationStack {
            Form {
                if row.review {
                    Section("Possible duplicate") {
                        Text("Excluded from totals until you confirm this second charge.")
                        if let match = store.book.entries.first(where: {
                            !$0.review && $0.cents == row.cents && $0.method == .wallet && $0.kind == .expense &&
                            Merchant.key($0.merchant) == Merchant.key(row.merchant) && abs($0.date.timeIntervalSince(row.date)) <= 120
                        }) {
                            Text("Also recorded at \(AU.format(match.date, "HH:mm:ss")) · \(match.title)").font(.caption)
                        }
                        Button("Discard duplicate", role: .destructive) { deleting = true }
                    }
                }
                Section {
                    Picker("Type", selection: $row.kind) {
                        ForEach(Kind.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }.pickerStyle(.segmented)
                    HStack {
                        Text("AUD").foregroundStyle(.secondary)
                        TextField("0.00", text: $amount).keyboardType(.decimalPad).font(.title2.monospacedDigit())
                            .accessibilityIdentifier("amountField")
                    }
                    TextField("Merchant", text: $row.merchant).accessibilityIdentifier("merchantField")
                        .onChange(of: row.merchant) { _, name in
                            guard original == nil && !customised else { return }
                            let guess = Merchant.match(name, store.book.prefs)
                            row.category = guess?.id
                            row.fixed = guess?.fixed ?? false
                        }
                    DatePicker("Melbourne", selection: $row.date, in: Date(timeIntervalSince1970: 0)...max(Date(), original?.date ?? row.date))
                    Picker("Payment", selection: $row.method) {
                        ForEach(Method.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                }
                Section {
                    Picker("Category", selection: Binding(get: { row.category ?? "" }, set: { value in
                        customised = true
                        row.category = value.isEmpty ? nil : value
                        row.fixed = store.book.prefs.group(value)?.fixed ?? false
                    })) {
                        Text("Uncategorised").tag("")
                        ForEach(store.book.prefs.categories.filter { !$0.hidden || $0.id == row.category }) { group in
                            Text(group.name).tag(group.id)
                        }
                    }
                    if row.kind != .income {
                        Toggle("Fixed expense", isOn: Binding(get: { row.fixed }, set: { value in
                            row.fixed = value
                            customised = true
                        }))
                    }
                    if row.category != nil && !Merchant.key(row.merchant).isEmpty {
                        Toggle("Remember this merchant", isOn: $learn)
                    }
                    LabeledContent("Source", value: row.origin.rawValue)
                }
                if original != nil && !row.review {
                    Button("Delete transaction", role: .destructive) { deleting = true }
                }
            }
            .ledgerList().navigationTitle(original == nil ? "New transaction" : "Edit transaction")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(row.review ? "Keep both" : "Save") { save() }.accessibilityIdentifier("saveTransaction")
                }
            }
            .confirmationDialog("Remove this record?", isPresented: $deleting, titleVisibility: .visible) {
                Button("Delete", role: .destructive) {
                    guard let original else { return }
                    do { try store.commit { try $0.remove(original) }; dismiss() }
                    catch { self.error = error.localizedDescription }
                }
            }
            .alert("Could not save", isPresented: Binding(get: { !error.isEmpty }, set: { if !$0 { error = "" } })) {
                Button("OK") { error = "" }
            } message: { Text(error) }
        }
        .tint(.sage)
        .modifier(EditorPrivacy())
    }

    private func save() {
        do {
            var copy = row
            copy.cents = try Money.parse(amount)
            copy.review = false
            if copy.kind == .income { copy.fixed = false }
            try store.commit { try $0.save(copy, replacing: original, remember: learn) }
            dismiss()
        } catch { self.error = error.localizedDescription }
    }
}
