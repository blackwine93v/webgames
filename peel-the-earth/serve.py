#!/usr/bin/env python3
"""Server tĩnh nhỏ để chơi game trên localhost và trên điện thoại cùng mạng Wi-Fi.
Dùng:  python3 serve.py [cổng]     (mặc định 8080)"""
import http.server, socketserver, socket, sys, os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
os.chdir(os.path.dirname(os.path.abspath(__file__)))

def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1)); return s.getsockname()[0]
    except Exception:
        return '127.0.0.1'
    finally:
        s.close()

class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def log_message(self, *a): pass

socketserver.TCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(('0.0.0.0', PORT), H) as srv:
    print('\n  LỘT TRÁI ĐẤT đang chạy!\n')
    print(f'  Máy tính : http://localhost:{PORT}')
    print(f'  Điện thoại (cùng Wi-Fi): http://{lan_ip()}:{PORT}')
    print('\n  Nhấn Ctrl+C để dừng.\n')
    try: srv.serve_forever()
    except KeyboardInterrupt: print('Đã dừng.')
