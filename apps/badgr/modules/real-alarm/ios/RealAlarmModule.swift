import ActivityKit
import CryptoKit
import ExpoModulesCore
import SwiftUI

#if canImport(AlarmKit)
import AlarmKit

@available(iOS 26.0, *)
struct BadgrAlarm: AlarmMetadata {}
#endif

struct WantedAlarm: Record {
  @Field var key: String = ""
  /// Milliseconds since 1970, as JavaScript counts.
  @Field var at: Double = 0
  @Field var title: String = ""
  @Field var sound: String?

  /// The same alarm always gets the same id, and any change to it gets another.
  var id: UUID {
    let digest = Array(SHA256.hash(data: Data("\(key)|\(Int64(at))|\(title)|\(sound ?? "")".utf8)).prefix(16))
    return digest.withUnsafeBytes { UUID(uuid: $0.loadUnaligned(as: uuid_t.self)) }
  }
}

public class RealAlarmModule: Module {
  /// Why the system turned one down, the last time it was asked to hold any.
  static var trouble = ""

  public func definition() -> ModuleDefinition {
    Name("RealAlarm")

    Function("state") { () -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return Self.say(AlarmManager.shared.authorizationState) }
      #endif
      return "never"
    }

    AsyncFunction("ask") { () async -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        guard let answer = try? await AlarmManager.shared.requestAuthorization() else { return "no" }
        return Self.say(answer)
      }
      #endif
      return "never"
    }

    /// Stops what is ringing right now, because it was answered in the app.
    Function("hush") { () -> Void in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let manager = AlarmManager.shared
        for alarm in (try? manager.alarms) ?? [] where alarm.state == .alerting { try? manager.stop(id: alarm.id) }
      }
      #endif
    }

    /// How many the system has, by its own count, and what it had against the rest.
    Function("holding") { () -> [String: Any] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return ["count": ((try? AlarmManager.shared.alarms) ?? []).count, "trouble": Self.trouble] }
      #endif
      return ["count": 0, "trouble": ""]
    }

    /// Makes the system's alarms match this list. Gives back the keys it is holding.
    AsyncFunction("arm") { (wanted: [WantedAlarm]) async -> [String] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return await Self.arm(wanted) }
      #endif
      return []
    }
  }

  #if canImport(AlarmKit)
  @available(iOS 26.0, *)
  static func say(_ state: AlarmManager.AuthorizationState) -> String {
    switch state {
    case .authorized: return "yes"
    case .denied: return "no"
    default: return "ask"
    }
  }

  @available(iOS 26.0, *)
  static func arm(_ wanted: [WantedAlarm]) async -> [String] {
    let manager = AlarmManager.shared
    let have = (try? manager.alarms) ?? []
    let want = Dictionary(wanted.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    for alarm in have where want[alarm.id] == nil {
      // One that is ringing right now is for the person to stop, not for us.
      if alarm.state != .alerting { try? manager.cancel(id: alarm.id) }
    }
    guard manager.authorizationState == .authorized else { return [] }

    let held = Set(have.map(\.id))
    var holding: [String] = []
    trouble = ""
    for (id, item) in want {
      if held.contains(id) {
        holding.append(item.key)
        continue
      }
      let title = LocalizedStringResource(stringLiteral: item.title)
      let alert: AlarmPresentation.Alert
      if #available(iOS 26.1, *) {
        alert = AlarmPresentation.Alert(title: title, secondaryButton: nil, secondaryButtonBehavior: nil)
      } else {
        alert = AlarmPresentation.Alert(title: title, stopButton: AlarmButton(text: "Stop", textColor: .white, systemImageName: "stop.fill"), secondaryButton: nil, secondaryButtonBehavior: nil)
      }
      let attributes = AlarmAttributes<BadgrAlarm>(presentation: AlarmPresentation(alert: alert), metadata: BadgrAlarm(), tintColor: Color(red: 0.94, green: 0.64, blue: 0.18))
      let sound: AlertConfiguration.AlertSound = item.sound.map { .named($0) } ?? .default
      let plan = AlarmManager.AlarmConfiguration<BadgrAlarm>.alarm(schedule: .fixed(Date(timeIntervalSince1970: item.at / 1000)), attributes: attributes, stopIntent: nil, secondaryIntent: nil, sound: sound)
      do {
        _ = try await manager.schedule(id: id, configuration: plan)
        holding.append(item.key)
      } catch {
        trouble = String(describing: error)
        NSLog("badgr.me: a real alarm was turned down: %@", trouble)
      }
    }
    return holding
  }
  #endif
}
