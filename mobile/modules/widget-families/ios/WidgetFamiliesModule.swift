import ExpoModulesCore
import WidgetKit

// The sizes of the app's widgets the athlete has added, by WidgetKit's names, such as systemSmall.
// expo-widgets cannot say this, so the app asks WidgetKit itself.
public class WidgetFamiliesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WidgetFamilies")

    AsyncFunction("installed") { (promise: Promise) in
      WidgetCenter.shared.getCurrentConfigurations { result in
        switch result {
        case .success(let widgets):
          promise.resolve(widgets.map { Self.name(of: $0.family) })
        case .failure(let error):
          promise.reject("ERR_WIDGET_FAMILIES", error.localizedDescription)
        }
      }
    }
  }

  private static func name(of family: WidgetFamily) -> String {
    switch family {
    case .systemSmall: return "systemSmall"
    case .systemMedium: return "systemMedium"
    case .systemLarge: return "systemLarge"
    case .systemExtraLarge: return "systemExtraLarge"
    case .accessoryCircular: return "accessoryCircular"
    case .accessoryRectangular: return "accessoryRectangular"
    case .accessoryInline: return "accessoryInline"
    @unknown default: return "unknown"
    }
  }
}
