package bookings

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"drivethrough/internal/auth"
	"drivethrough/internal/models"
	"drivethrough/internal/testsupport"
)

// dbDriverLookup is the smallest DriverLookup needed by DriverCancel.
type dbDriverLookup struct{ db *testsupport.DB }

func (l dbDriverLookup) GetDriverProfile(ctx context.Context, userID uuid.UUID) (*models.Driver, error) {
	var d models.Driver
	err := l.db.Pool.QueryRow(ctx, `
		SELECT id, user_id, status, verification_status FROM drivers WHERE user_id = $1
	`, userID).Scan(&d.ID, &d.UserID, &d.Status, &d.VerificationStatus)
	if err != nil {
		return nil, err
	}
	return &d, nil
}

// TestCancelHandlersPersistReason checks that the JSON reason the UI sends on
// both cancel endpoints actually reaches booking_events.notes. Previously both
// handlers declared a Reason field but never decoded r.Body, so every
// cancellation was recorded with an empty note.
func TestCancelHandlersPersistReason(t *testing.T) {
	db := testsupport.NewDB(t)
	db.Truncate(t)

	customerID := db.UUID(t,
		`INSERT INTO users (name, phone, role) VALUES ('Customer', '9000000001', 'CUSTOMER') RETURNING id`)
	vehicleID := db.UUID(t,
		`INSERT INTO vehicles (user_id, registration_number, make, model, year, transmission, fuel_type, class)
		 VALUES ($1, 'KA01AB1234', 'Toyota', 'Innova', 2022, 'AUTOMATIC', 'DIESEL', 'SUV') RETURNING id`,
		customerID)
	cancelBookingID := db.UUID(t,
		`INSERT INTO bookings (customer_id, vehicle_id, booking_type, pickup_location, pickup_lat, pickup_lng, status)
		 VALUES ($1, $2, 'HOURLY', 'Koramangala', 12.9352, 77.6245, 'REQUESTED') RETURNING id`,
		customerID, vehicleID)

	driverUserID := db.UUID(t,
		`INSERT INTO users (name, phone, role) VALUES ('Driver', '9000000002', 'DRIVER') RETURNING id`)
	driverID := db.UUID(t,
		`INSERT INTO drivers (user_id, status, verification_status) VALUES ($1, 'BUSY', 'APPROVED') RETURNING id`,
		driverUserID)
	driverCancelBookingID := db.UUID(t,
		`INSERT INTO bookings (customer_id, driver_id, vehicle_id, booking_type, pickup_location, pickup_lat, pickup_lng, status)
		 VALUES ($1, $2, $3, 'HOURLY', 'Indiranagar', 12.9718, 77.6412, 'DRIVER_ASSIGNED') RETURNING id`,
		customerID, driverID, vehicleID)

	svc := NewService(NewRepository(db.Pool), nil, nil, dbDriverLookup{db}, 6)
	h := NewHandler(svc, nil)

	router := chi.NewRouter()
	router.Post("/bookings/{id}/cancel", h.CancelBooking)
	router.Post("/driver/bookings/{id}/cancel", h.DriverCancel)

	cases := []struct {
		name      string
		path      string
		userID    uuid.UUID
		role      models.UserRole
		bookingID uuid.UUID
		reason    string
	}{
		{"customer cancel", "/bookings/" + cancelBookingID.String() + "/cancel", customerID, models.RoleCustomer, cancelBookingID, "plans changed"},
		{"driver cancel", "/driver/bookings/" + driverCancelBookingID.String() + "/cancel", driverUserID, models.RoleDriver, driverCancelBookingID, "vehicle breakdown"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, tc.path,
				strings.NewReader(`{"reason":"`+tc.reason+`"}`))
			req.Header.Set("Content-Type", "application/json")
			req = req.WithContext(auth.WithUser(req.Context(), &auth.Claims{
				UserID: tc.userID,
				Role:   tc.role,
			}))
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}

			var notes string
			err := db.Pool.QueryRow(t.Context(),
				`SELECT notes FROM booking_events WHERE booking_id = $1 ORDER BY created_at DESC LIMIT 1`,
				tc.bookingID).Scan(&notes)
			if err != nil {
				t.Fatalf("query booking_events: %v", err)
			}
			if notes != tc.reason {
				t.Errorf("notes = %q, want %q", notes, tc.reason)
			}
		})
	}
}
