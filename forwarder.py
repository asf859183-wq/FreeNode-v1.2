"""Tiny in-process TCP forwarder (public_port -> vm_ip:22). Works inside LXC/LXD containers where iptables DNAT is awkward."""
import socket, threading

_listeners = {}
_lock = threading.Lock()

def _pipe(a, b):
    try:
        while True:
            d = a.recv(65536)
            if not d: break
            b.sendall(d)
    except OSError: pass
    finally:
        for s in (a, b):
            try: s.shutdown(socket.SHUT_RDWR)
            except OSError: pass
            s.close()

def _serve(srv, target):
    while True:
        try: cli, _ = srv.accept()
        except OSError: return
        try: up = socket.create_connection(target, timeout=8)
        except OSError: cli.close(); continue
        up.settimeout(None); cli.settimeout(None)
        threading.Thread(target=_pipe, args=(cli, up), daemon=True).start()
        threading.Thread(target=_pipe, args=(up, cli), daemon=True).start()

def start(port, ip, dport=22, bind="0.0.0.0"):
    with _lock:
        stop_locked(port)
        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind((bind, int(port))); srv.listen(64)
        threading.Thread(target=_serve, args=(srv, (ip, dport)), daemon=True).start()
        _listeners[int(port)] = srv

def stop_locked(port):
    s = _listeners.pop(int(port), None)
    if s:
        try: s.shutdown(socket.SHUT_RDWR)
        except OSError: pass
        try: s.close()
        except OSError: pass

def stop(port):
    with _lock: stop_locked(port)
