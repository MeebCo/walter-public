import Foundation
import FoundationModels

@Generable
enum Move: String, Codable {
    case walkBlue, walkRed, walkCenter, runBlue, runRed, runCenter
    case faceBlue, faceRed, faceMe, wave, nod, shake, jump
    case redOn, redOff, stop, unsupported
}
@Generable
struct Plan: Codable {
    @Guide(description: "True only if the user explicitly asks for a reaction when a bell rings.")
    var onBell: Bool
    @Guide(description: "Actions in order. Return unsupported if the request cannot be accomplished.", .maximumCount(8))
    var moves: [Move]
}
struct CharacterProfile: Decodable {
    let name: String
    let id: Int
    let appearance: String
}

@main struct Planner {
    static func main() async throws {
        guard case .available = SystemLanguageModel.default.availability else { print("unavailable"); return }
        guard CommandLine.arguments.count > 1 else { print("available"); return }
        if CommandLine.arguments[1] == "--reply", CommandLine.arguments.count >= 3 {
            let env = ProcessInfo.processInfo.environment
            let defaultId = Int(env["MEEBIT_ID"] ?? "") ?? 5061
            let defaultName = (env["MEEBIT_NAME"]?.isEmpty == false) ? env["MEEBIT_NAME"]! : "Meebit #\(defaultId)"
            let fallback = CharacterProfile(name: defaultName, id: defaultId, appearance: "a human Meebit")
            let profile = (try? JSONDecoder().decode(CharacterProfile.self, from: Data(contentsOf: URL(fileURLWithPath: "app/character.json")))) ?? fallback
            let voice = LanguageModelSession(instructions: """
            You're \(profile.name), Meebit number \(profile.id), \(profile.appearance), standing beside a 3D monitor on the left and a beacon on the right. Reply directly in one short spoken sentence of at most 20 words. First person. No stage directions or formatting. You can walk, wave, jump, nod, and turn the beacon on and off. You cannot perform a physical action in this answer.
            """)
            let reply = try await voice.respond(to: CommandLine.arguments[2])
            print(String(reply.content.prefix(240)))
            return
        }
        let session = LanguageModelSession(instructions: """
        You control a Meebit. Translate commands into the smallest sequence of moves in the requested order. Left is walkBlue/faceBlue, right is walkRed/faceRed, beacon is on the right (redOn/redOff). Home is center. Left and right are screen directions. faceMe turns toward the viewer. Wave is a greeting. shake means shake head no. Switching the beacon on or off includes walking to it automatically. Do not change the beacon unless requested. Do not add extra actions. An impossible request gets only unsupported. Look and face mean turn in place. Look left = faceBlue. Look right = faceRed. Follow the verbs precisely. Run, sprint or hurry means run, never walk. Use walk for ordinary movement. Examples:
        "Hurry to the right and say hi" -> runRed, wave.
        "When I ring the bell, jump and wave" -> onBell true, jump, wave.
        "Head left, wave and run back to the middle" -> walkBlue, wave, runCenter.
        "Run to the right and wave" -> runRed, wave.
        "Turn the beacon on and come back" -> redOn, walkCenter.
        "Look left then shake your head" -> faceBlue, shake.
        "Turn the beacon off then nod" -> redOff, nod.
        """)
        let plan = try await session.respond(to: CommandLine.arguments[1], generating: Plan.self, options: GenerationOptions(samplingMode: .greedy))
        print(String(decoding: try JSONEncoder().encode(plan.content), as: UTF8.self))
    }
}
