import Foundation
import AVFoundation
import Speech

// Accept mono, 16 kHz, signed little-endian PCM via stdin. No audio files.
@main struct Transcribe {
  static func main() async {
    do {
      let data = FileHandle.standardInput.readDataToEndOfFile()
      guard data.count >= 3200, data.count <= 32_000 * 50, data.count % 2 == 0 else { exit(2) }
      let module = SpeechTranscriber(locale: Locale(identifier:"en_US"), preset:.transcription)
      let analyzer = SpeechAnalyzer(modules: [module])
      let fmt = AVAudioFormat(commonFormat:.pcmFormatInt16,sampleRate:16000,channels:1,interleaved:false)!
      let n = AVAudioFrameCount(data.count / 2)
      guard let audio = AVAudioPCMBuffer(pcmFormat:fmt,frameCapacity:n) else { exit(2) }
      audio.frameLength = n
      _ = data.copyBytes(to: UnsafeMutableBufferPointer(start:audio.int16ChannelData![0],count:Int(n)))
      let converter = try await AnalyzerInputConverter.converter(compatibleWith:[module])
      let parts = try converter.convert(audio,at:nil) + converter.flush()
      let stream = AsyncStream<AnalyzerInput> { c in
        for part in parts { c.yield(part) }
        c.finish()
      }
      async let output: String = collect(module)
      if let last = try await analyzer.analyzeSequence(stream) {
        try await analyzer.finalizeAndFinish(through:last)
      } else {
        try await analyzer.finalizeAndFinishThroughEndOfInput()
      }
      print(try await output)
    } catch { exit(3) }
  }
  static func collect(_ module: SpeechTranscriber) async throws -> String {
    var text = ""
    for try await item in module.results where item.isFinal { text += String(item.text.characters) }
    return text.trimmingCharacters(in:.whitespacesAndNewlines)
  }
}
