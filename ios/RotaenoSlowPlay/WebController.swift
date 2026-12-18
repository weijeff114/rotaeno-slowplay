import UIKit
import WebKit
import CoreMotion
import UniformTypeIdentifiers

/// 把 android/assets/www 里的同一套界面塞进 WKWebView，
/// 再用 CoreMotion 把手机姿态每帧写进 JS 的 window.__nativeRoll / __nativeYaw。
final class WebController: UIViewController, WKUIDelegate, WKNavigationDelegate, UIDocumentPickerDelegate {

    private var webView: WKWebView!
    private let motion = CMMotionManager()
    private var timer: Timer?
    private var pendingCompletion: (([URL]?) -> Void)?
    private var lastRoll: Double = 0
    private var lastYaw: Double = 0

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let cfg = WKWebViewConfiguration()
        cfg.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        cfg.preferences.setValue(true, forKey: "allowUniversalAccessFromFileURLs")
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []

        // 告诉网页：原生壳接管陀螺仪
        let shim = "window.__nativeMode = true; window.__nativeRoll = 0; window.__nativeYaw = 0;"
        cfg.userContentController.addUserScript(
            WKUserScript(source: shim, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )

        webView = WKWebView(frame: view.bounds, configuration: cfg)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.bounces = false
        webView.scrollView.isScrollEnabled = false
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        if let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "www") {
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        } else {
            assertionFailure("www/index.html 没打进 bundle：把 android/assets/www 以「文件夹引用」方式加入工程")
        }
        startMotion()
    }

    // MARK: - 陀螺仪

    private func startMotion() {
        guard motion.isDeviceMotionAvailable else { return }
        motion.deviceMotionUpdateInterval = 1.0 / 60.0
        motion.startDeviceMotionUpdates(using: .xArbitraryZVertical)
        timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 30.0, repeats: true) { [weak self] _ in
            guard let self, let d = self.motion.deviceMotion else { return }
            let roll = d.attitude.roll
            let yaw = d.attitude.yaw
            // 变化太小就不推，省点电
            if abs(roll - self.lastRoll) < 0.002 && abs(yaw - self.lastYaw) < 0.002 { return }
            self.lastRoll = roll
            self.lastYaw = yaw
            self.webView.evaluateJavaScript(
                "window.__nativeRoll = \(roll); window.__nativeYaw = \(yaw);", completionHandler: nil)
        }
        RunLoop.main.add(timer!, forMode: .common)
    }

    override func viewWillDisappear(_ animated: Bool) {
        motion.stopDeviceMotionUpdates()
        timer?.invalidate()
        timer = nil
        super.viewWillDisappear(animated)
    }

    // MARK: - <input type=file>

    func webView(_ webView: WKWebView,
                 runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        pendingCompletion = completionHandler
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
        picker.allowsMultipleSelection = false
        picker.delegate = self
        picker.modalPresentationStyle = .pageSheet
        present(picker, animated: true)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        pendingCompletion?(urls)
        pendingCompletion = nil
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pendingCompletion?(nil)
        pendingCompletion = nil
    }
}
