package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthReportsBuildVersion(t *testing.T) {
	for _, tc := range []struct {
		name    string
		version string
		want    string
	}{
		{name: "stamped version", version: "v1.2.3", want: "v1.2.3"},
		{name: "defaults to dev", version: "", want: "dev"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			healthHandler(tc.version).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/health", nil))
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", rec.Code)
			}
			var body map[string]string
			if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
				t.Fatalf("invalid JSON %q: %v", rec.Body.String(), err)
			}
			if body["status"] != "ok" {
				t.Errorf("status = %q, want ok", body["status"])
			}
			if body["version"] != tc.want {
				t.Errorf("version = %q, want %q", body["version"], tc.want)
			}
		})
	}
}
