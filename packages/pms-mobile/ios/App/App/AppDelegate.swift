import UIKit
import Capacitor
import FirebaseCore
import FirebaseMessaging

// Plix PMS (com.plix.pms) on iOS. The server sends every staff push through
// Firebase Cloud Messaging (pms-notifications.server.ts), the same as for
// Android, so this app registers an FCM token rather than the raw APNs one:
// APNs gives the device token to Firebase, and the FCM token is what reaches
// @capacitor/push-notifications' "registration" event (pms-push.ts).
//
// Foreground banners need nothing here: Capacitor's own notification router
// presents a push that arrives while the app is open, using
// PushNotifications.presentationOptions in capacitor.config.ts.
//
// Deep links (com.plix.pms://oauth-callback after Google sign-in) arrive
// through SceneDelegate, which hands them to Capacitor's App plugin.
@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // GoogleService-Info.plist comes from the Firebase console (see the
        // package README). Without it the app still runs; push registration
        // just reports an error instead of crashing at launch.
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            FirebaseApp.configure()
        }
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        guard FirebaseApp.app() != nil else {
            let error = NSError(domain: "PlixPMS", code: 1, userInfo: [NSLocalizedDescriptionKey: "GoogleService-Info.plist is not in the app, so there is no FCM token to register."])
            NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
            return
        }
        Messaging.messaging().apnsToken = deviceToken
        Messaging.messaging().token { token, error in
            if let error = error {
                NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
            } else if let token = token {
                NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: token)
            }
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    // Only used if the scene manifest is ever removed; SceneDelegate handles URLs today.
    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
