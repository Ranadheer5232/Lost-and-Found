import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    public_board_browse: {
      executor: "ramping-vus",
      startVUs: 5,
      stages: [
        { duration: "20s", target: 25 },
        { duration: "40s", target: 50 },
        { duration: "20s", target: 0 },
      ],
      exec: "browsePublicBoard",
    },
    claim_questions_check: {
      executor: "constant-vus",
      vus: 10,
      duration: "60s",
      exec: "probeHealthAndBoardDetail",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<350"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3000";

export function browsePublicBoard() {
  const boardRes = http.get(`${BASE_URL}/api/public/board?limit=12`);
  check(boardRes, {
    "board status 200": (r) => r.status === 200,
    "board returns items array": (r) => Array.isArray(r.json("items")),
  });

  const mapRes = http.get(`${BASE_URL}/api/public/map`);
  check(mapRes, {
    "map status 200": (r) => r.status === 200,
  });

  sleep(0.5);
}

export function probeHealthAndBoardDetail() {
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, { "health ok": (r) => r.status === 200 });

  const boardRes = http.get(`${BASE_URL}/api/public/board?limit=1`);
  const firstId = boardRes.json("items.0.id");
  if (firstId) {
    const detailRes = http.get(`${BASE_URL}/api/public/items/${firstId}`);
    check(detailRes, { "detail status 200": (r) => r.status === 200 });
  }
  sleep(0.5);
}
