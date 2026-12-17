import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        return true
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // iOS 后台策略：切入后台后暂停持续麦克风拾音，仅保留短时音频播报或系统通知唤醒
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // 返回前台后由 WebView 生命周期桥接触发会话刷新与设备状态重连
    }
}
