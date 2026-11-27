import CoreTransferable
import PatchDomain
import SwiftUI
import Take5Core
import UniformTypeIdentifiers

extension UTType {
    static let sysex = UTType(importedAs: "io.github.notbrent.take5.syx", conformingTo: .data)
}

/// A file handed to the share sheet with its name.
struct ExportFile: Transferable {
    let name: String
    let data: Data

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(exportedContentType: .data) { file in
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let url = dir.appendingPathComponent(file.name)
            try file.data.write(to: url)
            return SentTransferredFile(url)
        }
    }
}

enum FileName {
    static func safe(_ s: String) -> String {
        let cleaned = s.map { $0.isLetter || $0.isNumber || $0 == "-" ? $0 : "_" }
        return String(cleaned).trimmingCharacters(in: CharacterSet(charactersIn: "_"))
    }
}

struct ExportMenu: View {
    let captured: CapturedPatch
    var live: LiveState?
    var displayName: String?
    @State private var copied = false

    var body: some View {
        let patch = captured.patch
        let base = FileName.safe(displayName ?? patch.name)
        let context = captured.exportContext(displayName: displayName)
        Menu {
            Button {
                UIPasteboard.general.string = MarkdownExporter.patch(patch, context: context)
                copied = true
            } label: {
                Label("Copy Patch as Markdown", systemImage: "doc.on.doc")
            }
            ShareLink(item: ExportFile(name: base + ".md", data: Data(MarkdownExporter.patch(patch, context: context).utf8)), preview: SharePreview(base + ".md")) {
                Label("Share Markdown", systemImage: "text.alignleft")
            }
            if let json = try? JSONExporter.patch(patch, context: context) {
                ShareLink(item: ExportFile(name: base + ".json", data: json), preview: SharePreview(base + ".json")) {
                    Label("Share JSON", systemImage: "curlybraces")
                }
            }
            ShareLink(item: ExportFile(name: base + (patch.dump.origin == .editBuffer ? "-editbuffer" : "") + ".syx", data: Data(patch.dump.message)),
                      preview: SharePreview(base + ".syx")) {
                Label("Share Original SysEx", systemImage: "waveform")
            }
            if let live, !live.changes.isEmpty {
                Section("Inferred live state (not a hardware dump)") {
                    Button {
                        UIPasteboard.general.string = MarkdownExporter.patch(live.inferredPatch, context: live.exportContext)
                        copied = true
                    } label: {
                        Label("Copy Live State as Markdown", systemImage: "doc.on.doc")
                    }
                }
            }
        } label: {
            Label("Export", systemImage: "square.and.arrow.up")
        }
        .accessibilityIdentifier("exportMenu")
        .alert("Copied", isPresented: $copied) {
            Button("OK") {}
        } message: {
            Text(live?.changes.isEmpty == false ? "Changes made on the Take 5 since capture are not in a plain patch export. Capture again for an exact copy." : "Paste it into any document or assistant.")
        }
    }
}
