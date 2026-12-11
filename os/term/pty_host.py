"""Pyrex terminal host: runs one command (Claude Code or Codex) in a real terminal and relays it.

The bridge starts one of these per terminal tab in the Pyrex window. It talks JSON lines:
  stdin   {"t": "in", "d": "<keystrokes>"}   {"t": "resize", "cols": 120, "rows": 30}   {"t": "close"}
  stdout  {"t": "out", "d": "<screen output>"}   {"t": "exit", "code": 0}
Windows uses pywinpty (ConPTY, the console API Windows Terminal uses); elsewhere Python's own pty
module, which is how this is tested. It runs only the command it was given, in the folder it was
given, and sends nothing anywhere except to the bridge that started it.

usage: pty_host.py --cols 120 --rows 30 --cwd <folder> -- <command> [args...]
"""
import json
import os
import sys
import threading

def emit(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()

def parse(argv):
    opts = {"cols": 120, "rows": 30, "cwd": os.getcwd()}
    i = 0
    while i < len(argv) and argv[i] != "--":
        k = argv[i].lstrip("-")
        opts[k] = int(argv[i + 1]) if k in ("cols", "rows") else argv[i + 1]
        i += 2
    return opts, argv[i + 1:]

def env():
    e = dict(os.environ)
    e["TERM"] = "xterm-256color"
    e["COLORTERM"] = "truecolor"
    return e

def run_windows(opts, cmd):
    from winpty import PtyProcess  # pywinpty
    proc = PtyProcess.spawn(cmd, cwd=opts["cwd"], dimensions=(opts["rows"], opts["cols"]), env=env())

    def pump():
        while True:
            try:
                data = proc.read(4096)
            except EOFError:
                break
            except Exception:
                if not proc.isalive():
                    break
                continue
            if data:
                emit({"t": "out", "d": data})
        emit({"t": "exit", "code": proc.exitstatus if proc.exitstatus is not None else 0})
        os._exit(0)

    threading.Thread(target=pump, daemon=True).start()
    for line in sys.stdin:
        try:
            m = json.loads(line)
        except ValueError:
            continue
        if m.get("t") == "in":
            proc.write(m.get("d", ""))
        elif m.get("t") == "resize":
            proc.setwinsize(int(m.get("rows", 30)), int(m.get("cols", 120)))
        elif m.get("t") == "close":
            break
    try:
        proc.terminate(force=True)
    except Exception:
        pass
    os._exit(0)

def run_posix(opts, cmd):
    import codecs
    import fcntl
    import pty
    import struct
    import subprocess
    import termios

    master, slave = pty.openpty()

    def size(rows, cols):
        fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    size(opts["rows"], opts["cols"])
    proc = subprocess.Popen(cmd, cwd=opts["cwd"], env=env(), stdin=slave, stdout=slave, stderr=slave,
                            start_new_session=True, close_fds=True)
    os.close(slave)
    dec = codecs.getincrementaldecoder("utf-8")(errors="replace")

    def resize(rows, cols):
        fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    def pump():
        while True:
            try:
                data = os.read(master, 4096)
            except OSError:
                break
            if not data:
                break
            text = dec.decode(data)
            if text:
                emit({"t": "out", "d": text})
        emit({"t": "exit", "code": proc.wait()})
        os._exit(0)

    threading.Thread(target=pump, daemon=True).start()
    for line in sys.stdin:
        try:
            m = json.loads(line)
        except ValueError:
            continue
        if m.get("t") == "in":
            os.write(master, m.get("d", "").encode("utf-8"))
        elif m.get("t") == "resize":
            resize(int(m.get("rows", 30)), int(m.get("cols", 120)))
        elif m.get("t") == "close":
            break
    try:
        proc.terminate()
    except Exception:
        pass
    os._exit(0)

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--check":
        # Can this machine host terminals? (the bridge asks once at start)
        try:
            if os.name == "nt":
                import winpty  # noqa: F401
            else:
                import pty  # noqa: F401
            print("ok")
        except Exception as e:  # pywinpty not installed yet
            print("missing: " + str(e))
        sys.exit(0)
    opts, cmd = parse(sys.argv[1:])
    if not cmd:
        emit({"t": "out", "d": "No command given.\r\n"})
        emit({"t": "exit", "code": 2})
        sys.exit(2)
    (run_windows if os.name == "nt" else run_posix)(opts, cmd)
