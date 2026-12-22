import Foundation
import CoreAudio
import AudioToolbox
import AVFoundation

guard CommandLine.arguments.count >= 2 else {
    fputs("Usage: play_device <device-name-substring> [wav-path]\n", stderr)
    exit(2)
}

let targetName = CommandLine.arguments[1].lowercased()
let oneShotPath = CommandLine.arguments.count >= 3 ? CommandLine.arguments[2] : nil

func findOutputDeviceID(matching needle: String) -> AudioDeviceID? {
    var addr = AudioObjectPropertyAddress(
        mSelector: kAudioHardwarePropertyDevices,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain
    )
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr else { return nil }
    let count = Int(size) / MemoryLayout<AudioDeviceID>.size
    var devices = [AudioDeviceID](repeating: 0, count: count)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &devices) == noErr else { return nil }

    for dev in devices {
        var outAddr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyStreams,
            mScope: kAudioDevicePropertyScopeOutput,
            mElement: kAudioObjectPropertyElementMain
        )
        var outSize: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(dev, &outAddr, 0, nil, &outSize) == noErr, outSize > 0 else { continue }

        var nameAddr = AudioObjectPropertyAddress(
            mSelector: kAudioObjectPropertyName,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var cfName: Unmanaged<CFString>?
        var nameSize = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(dev, &nameAddr, 0, nil, &nameSize, &cfName) == noErr,
              let name = cfName?.takeRetainedValue() as String? else { continue }
        if name.lowercased().contains(needle) { return dev }
    }
    return nil
}

guard var deviceID = findOutputDeviceID(matching: targetName) else {
    fputs("Output device not found: \(targetName)\n", stderr)
    exit(3)
}

let engine = AVAudioEngine()
let player = AVAudioPlayerNode()
engine.attach(player)

guard let audioUnit = engine.outputNode.audioUnit else {
    fputs("No audioUnit on outputNode\n", stderr)
    exit(4)
}
let status = AudioUnitSetProperty(
    audioUnit,
    kAudioOutputUnitProperty_CurrentDevice,
    kAudioUnitScope_Global,
    0,
    &deviceID,
    UInt32(MemoryLayout<AudioDeviceID>.size)
)
if status != noErr {
    fputs("AudioUnitSetProperty failed: \(status)\n", stderr)
    exit(5)
}

var connectedFormat = AVAudioFormat(standardFormatWithSampleRate: 22050, channels: 2)!
engine.connect(player, to: engine.mainMixerNode, format: connectedFormat)
engine.mainMixerNode.outputVolume = 1.0
try engine.start()
player.play()

func emit(_ obj: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: obj),
       let str = String(data: data, encoding: .utf8) {
        print(str)
        fflush(stdout)
    }
}

func playFile(_ path: String, id: String?) {
    defer {
        if id != nil {
            try? FileManager.default.removeItem(atPath: path)
        }
    }
    do {
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
        let fmt = file.processingFormat
        let frameCount = AVAudioFrameCount(file.length)
        guard let monoBuf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: frameCount) else { return }
        try file.read(into: monoBuf)
        let stereoFmt = AVAudioFormat(standardFormatWithSampleRate: fmt.sampleRate, channels: 2)!
        guard let stereoBuf = AVAudioPCMBuffer(pcmFormat: stereoFmt, frameCapacity: monoBuf.frameLength) else { return }
        stereoBuf.frameLength = monoBuf.frameLength
        if let src = monoBuf.floatChannelData?[0], let dstL = stereoBuf.floatChannelData?[0], let dstR = stereoBuf.floatChannelData?[1] {
            let n = Int(monoBuf.frameLength)
            memcpy(dstL, src, n * MemoryLayout<Float>.size)
            memcpy(dstR, src, n * MemoryLayout<Float>.size)
        }
        if stereoFmt.sampleRate != connectedFormat.sampleRate {
            player.stop()
            engine.disconnectNodeOutput(player)
            engine.connect(player, to: engine.mainMixerNode, format: stereoFmt)
            connectedFormat = stereoFmt
        }
        if !engine.isRunning { try engine.start() }
        if !player.isPlaying { player.play() }
        if let id = id {
            player.scheduleBuffer(stereoBuf, completionCallbackType: .dataPlayedBack) { _ in
                emit(["id": id, "done": true])
            }
        } else {
            let sem = DispatchSemaphore(value: 0)
            player.scheduleBuffer(stereoBuf, completionCallbackType: .dataPlayedBack) { _ in sem.signal() }
            let dur = Double(file.length) / fmt.sampleRate
            _ = sem.wait(timeout: .now() + dur + 1.5)
        }
    } catch {
        emit(["id": id ?? "", "error": error.localizedDescription])
    }
}

if let path = oneShotPath {
    playFile(path, id: nil)
    player.stop()
    engine.stop()
    exit(0)
}

// Persistent warm daemon mode: reads JSON lines from stdin
emit(["ready": true, "device": targetName])
while let line = readLine() {
    guard let data = line.data(using: .utf8),
          let req = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { continue }
    if req["stop"] as? Bool == true {
        player.stop()
        player.play()
        emit(["stopped": true])
        continue
    }
    if let path = req["wavPath"] as? String {
        let id = req["id"] as? String ?? UUID().uuidString
        playFile(path, id: id)
    }
}
player.stop()
engine.stop()
