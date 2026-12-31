import SwiftUI
import UniformTypeIdentifiers

struct LedgerDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json, .commaSeparatedText] }
    let bytes: Data
    init(_ bytes: Data) { self.bytes = bytes }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw LedgerError.archive }
        bytes = data
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: bytes)
    }
}

struct TransferView: View {
    @EnvironmentObject private var store: Store
    @State private var export = false
    @State private var importing = false
    @State private var document: LedgerDocument?
    @State private var type = UTType.json
    @State private var pending: Book?
    @State private var before: Book?
    @State private var confirm = false
    @State private var notice = ""
    var body: some View {
        Form {
            Section {
                Button("Export transactions as CSV") { prepare(.commaSeparatedText) }
                Button("Save complete backup") { prepare(.json) }
            } footer: { Text("Exports are readable files. Choose On My iPhone to keep them local. CSV is for analysis only.") }
            Section {
                Button("Choose backup to restore") { importing = true }
            } footer: {
                Text("Back up your current ledger first. Restore replaces all transactions, categories, budgets, preferences and action history. It does not append records.")
            }
            if !notice.isEmpty { Text(notice).foregroundStyle(.secondary) }
        }
        .ledgerList().navigationTitle("Data")
        .fileExporter(isPresented: $export, document: document, contentType: type,
                      defaultFilename: "Ledger-" + AU.format(Date(), "yyyy-MM-dd-HHmmss")) { result in
            do { _ = try result.get(); notice = "File exported." }
            catch { store.message = error.localizedDescription }
            document = nil
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
            do {
                let url = try result.get()
                let allowed = url.startAccessingSecurityScopedResource()
                defer { if allowed { url.stopAccessingSecurityScopedResource() } }
                guard let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize,
                      size <= 64 * 1024 * 1024 else { throw LedgerError.archive }
                let book = try Archive.read(Data(contentsOf: url))
                guard book != store.book else { notice = "This backup already matches your ledger."; return }
                pending = book
                before = store.book
                confirm = true
            } catch { store.message = error.localizedDescription }
        }
        .alert("Replace this ledger?", isPresented: $confirm, presenting: pending) { incoming in
            Button("Replace everything", role: .destructive) {
                guard let before else { return }
                if store.edit({ try $0.restore(incoming, expected: before) }) { notice = "Backup restored." }
                pending = nil
                self.before = nil
            }
            Button("Cancel", role: .cancel) { pending = nil; before = nil }
        } message: { incoming in
            let ids = Set(store.book.entries.map(\.id))
            let shared = incoming.entries.filter { ids.contains($0.id) }.count
            Text("Replace \(ids.count) transactions with \(incoming.entries.count) from backup? \(shared) IDs overlap. Entries absent from the file will be removed.")
        }
    }

    private func prepare(_ format: UTType) {
        do {
            let data: Data
            if format == .json { data = try Archive.encode(store.book) }
            else { data = Archive.csv(store.book) }
            type = format
            document = LedgerDocument(data)
            export = true
        } catch { store.message = error.localizedDescription }
    }
}
