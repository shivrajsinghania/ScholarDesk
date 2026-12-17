import os
import sys
import threading
import webbrowser

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from backend import config as cfg
from backend.handler import start_http_server


def main():
    srv = start_http_server()
    server_thread = threading.Thread(target=srv.serve_forever, daemon=True)
    server_thread.start()

    portal_url = f"http://127.0.0.1:{cfg.ACTIVE_PORT}/"
    lan_url = f"http://{cfg.get_lan_ip()}:{cfg.ACTIVE_PORT}/"
    print(f"DIGITAL TECH Portal URL : {portal_url}")
    print(f"DIGITAL TECH LAN URL    : {lan_url}")

    try:
        import webview

        webview.create_window(
            title="DIGITAL TECH — Computer Training Centre",
            url=portal_url,
            width=1280,
            height=820,
            min_size=(980, 640),
        )
        webview.start()
    except Exception as exc:
        print(f"PyWebView unavailable ({exc}); opening default browser instead.")
        webbrowser.open(portal_url)
        try:
            server_thread.join()
        except KeyboardInterrupt:
            pass
    finally:
        try:
            srv.shutdown()
            srv.server_close()
        except Exception:
            pass


if __name__ == "__main__":
    main()
