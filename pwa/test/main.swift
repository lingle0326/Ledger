// Use the unmodified native app's exporter in CI. Never load a personal ledger.
import Foundation

let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
var ledger = Book()
let time = Date(timeIntervalSince1970: 1_767_225_600)
ledger.entries = [
    Entry(date: time, cents: 550, merchant: "Market Lane Coffee", category: "coffee", origin: .shortcut),
    Entry(date: time.addingTimeInterval(60), cents: 125, merchant: "Cafe, \"A\"", kind: .refund, method: .card),
    Entry(date: time.addingTimeInterval(90), cents: 550, merchant: "Market Lane Coffee", category: "coffee", origin: .shortcut, review: true)
]
ledger.prefs.rules["market lane"] = "coffee"
ledger.prefs.plans["2026-01"] = Plan(total: 180000)
try Archive.encode(ledger).write(to: output.appendingPathComponent("native.json"))
try Archive.csv(ledger).write(to: output.appendingPathComponent("native.csv"))
