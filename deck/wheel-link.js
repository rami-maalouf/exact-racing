// a guest controller sends input only. no account credentials or saves are
// exchanged through this socket. pending scans belong to the open panel.
export function wheelLink(receive) {
  let socket, timeout;
  function close() {
    clearTimeout(timeout);
    const old = socket;
    socket = null;
    old?.close();
  }

  function send(message) {
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 8192) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  function open(endpoint, hello) {
    close();
    const fail = () => {
      close();
      receive({ type: "offline" });
    };
    function deadline(ms) {
      clearTimeout(timeout);
      timeout = setTimeout(fail, ms);
    }
    try {
      const ws = socket = new WebSocket(endpoint);
      deadline(9000);
      ws.onopen = () => {
        if (socket === ws && hello) send(hello);
      };
      ws.onmessage = event => {
        if (socket !== ws) return;
        const message = JSON.parse(event.data);
        if (["invite", "confirm", "pending"].includes(message.type)) deadline(125000);
        else deadline(12000);
        receive(message);
      };
      ws.onclose = () => {
        if (socket === ws) fail();
      };
    } catch {
      fail();
    }
  }
  window.addEventListener("pagehide", () => {
    if (socket) {
      close();
      receive({ type: "offline" });
    }
  });
  return { open, send, close };
}

export function wheelEndpoint(path) {
  const served = document.querySelector('meta[name="race-services"]');
  const origin = served ? location.origin : "https://race.opencitystreets.com";
  return origin.replace(/^http/, "ws") + "/api/controller/" + path;
}
