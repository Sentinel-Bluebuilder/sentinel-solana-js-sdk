package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"reflect"

	"github.com/solana-foundation/solana-go/v2"

	"github.com/sentinel-official/sentinel-go-sdk/v3/api"
	"github.com/sentinel-official/sentinel-go-sdk/v3/nodeapi"
	"github.com/sentinel-official/sentinel-go-sdk/v3/providerapi"
	"github.com/sentinel-official/sentinel-go-sdk/v3/service"
)

// The names of the services in the case files: Go knows a service only when its package is part of the program.
import (
	_ "github.com/sentinel-official/sentinel-go-sdk/v3/wireguard"
	_ "github.com/sentinel-official/sentinel-go-sdk/v3/xray"
)

// apiJob is one call of the node API or of the provider API, as tests/side/api-side.ts writes it.
type apiJob struct {
	Address   string `json:"address"`
	API       string `json:"api"`
	Body      string `json:"body"`
	Call      string `json:"call"`
	Count     int    `json:"count"`
	SessionID string `json:"sessionId"`
	Tickets   string `json:"tickets"`
	TimeoutMs int64  `json:"timeoutMs"`
	URL       string `json:"url"`
}

// apiTold has the fields of Told in tests/side/api-side.ts.
type apiTold struct {
	Code    string  `json:"code,omitempty"`
	End     string  `json:"end"`
	Message *string `json:"message,omitempty"`
	Status  int     `json:"status,omitempty"`
	Value   *string `json:"value,omitempty"`
}

// callAPI makes one call. With a count it makes the same call that often, and gives only the values.
func callAPI(ctx context.Context, given apiJob) (any, error) {
	address, err := solana.PublicKeyFromBase58(given.Address)
	if err != nil {
		return nil, fmt.Errorf("reading the address: %w", err)
	}

	call, err := newCall(ctx, given, address)
	if err != nil {
		return nil, fmt.Errorf("making the client: %w", err)
	}

	if given.Count == 0 {
		return call()
	}

	values := make([]string, 0, given.Count)

	for range given.Count {
		answer, err := call()
		if err != nil {
			return nil, err
		}

		switch answer.End {
		case "value":
			values = append(values, *answer.Value)
		case "invalid", "unreadable":
			values = append(values, refused)
		case unknownService:
			values = append(values, unknownService)
		default:
			return nil, fmt.Errorf("call %d ended with %s, which says nothing about the answer", len(values), answer.End)
		}
	}

	return results{Results: values}, nil
}

func newCall(ctx context.Context, given apiJob, address solana.PublicKey) (func() (*apiTold, error), error) {
	if given.API == "provider" {
		client, err := providerapi.NewInsecureClient(given.URL, milliseconds(given.TimeoutMs))

		return func() (*apiTold, error) { return callProvider(ctx, client, given, address) }, err
	}

	client, err := nodeapi.NewInsecureClient(given.URL, milliseconds(given.TimeoutMs))

	return func() (*apiTold, error) { return callNode(ctx, client, given, address) }, err
}

func callNode(
	ctx context.Context,
	client *nodeapi.ClientWithResponses,
	given apiJob,
	address solana.PublicKey,
) (*apiTold, error) {
	switch given.Call {
	case "closeSession":
		return readAnswer(client.CloseSessionWithResponse(ctx, given.SessionID))
	case "getChannel":
		return readAnswer(client.GetChannelWithResponse(ctx, address))
	case "getHealth":
		return readAnswer(client.GetHealthWithResponse(ctx))
	case "getLease":
		return readAnswer(client.GetLeaseWithResponse(ctx, address, &nodeapi.GetLeaseParams{Tickets: &given.Tickets}))
	case "getLeaseEvents":
		return readAnswer(client.GetLeaseEventsWithResponse(ctx, address))
	case "getMetadata":
		return readAnswer(client.GetMetadataWithResponse(ctx))
	case "getSession":
		return readAnswer(client.GetSessionWithResponse(ctx, given.SessionID))
	case "getSessionEvents":
		return readAnswer(client.GetSessionEventsWithResponse(ctx, given.SessionID))
	case "openSession":
		var body nodeapi.OpenSessionRequest
		if err := readBody(given, &body); err != nil {
			return nil, err
		}

		return readAnswer(client.OpenSessionWithResponse(ctx, body))
	case "releaseTickets":
		var body nodeapi.ReleaseTicketsRequest
		if err := readBody(given, &body); err != nil {
			return nil, err
		}

		return readAnswer(client.ReleaseTicketsWithResponse(ctx, address, body))
	case "sendChannelVoucher", "sendLeaseVoucher":
		var body nodeapi.SendVoucherRequest
		if err := readBody(given, &body); err != nil {
			return nil, err
		}

		if given.Call == "sendLeaseVoucher" {
			return readAnswer(client.SendLeaseVoucherWithResponse(ctx, address, body))
		}

		return readAnswer(client.SendChannelVoucherWithResponse(ctx, address, body))
	default:
		return nil, fmt.Errorf("the node API has no call %q", given.Call)
	}
}

func callProvider(
	ctx context.Context,
	client *providerapi.ClientWithResponses,
	given apiJob,
	address solana.PublicKey,
) (*apiTold, error) {
	switch given.Call {
	case "getHealth":
		return readAnswer(client.GetHealthWithResponse(ctx))
	case "getMetadata":
		return readAnswer(client.GetMetadataWithResponse(ctx))
	case "getNodes":
		return readAnswer(client.GetNodesWithResponse(ctx))
	case "getPlanNodes":
		return readAnswer(client.GetPlanNodesWithResponse(ctx, address))
	case "issueTicket":
		var body providerapi.IssueTicketRequest
		if err := readBody(given, &body); err != nil {
			return nil, err
		}

		return readAnswer(client.IssueTicketWithResponse(ctx, body))
	default:
		return nil, fmt.Errorf("the provider API has no call %q", given.Call)
	}
}

func readBody(given apiJob, body any) error {
	if err := json.Unmarshal([]byte(given.Body), body); err != nil {
		return fmt.Errorf("reading the body: %w", err)
	}

	return nil
}

// unknownService stands for an answer that names a service which this program does not have, as in
// tests/side/random-side.ts.
const unknownService = "unknown-service"

// readAnswer takes what any call of the two clients gives. Each response is a struct of its own, with a Body, and with
// a JSON200 when the good answer is JSON.
func readAnswer(response any, err error) (*apiTold, error) {
	if err != nil {
		return readAPIError(err), nil
	}

	answer, ok := response.(interface{ StatusCode() int })
	if !ok {
		return nil, fmt.Errorf("%T has no status", response)
	}

	fields := reflect.ValueOf(response).Elem()
	body := fields.FieldByName("Body").Bytes()
	status := answer.StatusCode()
	value := fields.FieldByName("JSON200")

	if value.IsValid() && !value.IsNil() {
		raw, err := json.Marshal(value.Interface())
		if err != nil {
			return nil, fmt.Errorf("writing the value: %w", err)
		}

		text := string(raw)

		return &apiTold{End: "value", Value: &text}, nil
	}

	_, isEmpty := response.(*nodeapi.CloseSessionResponse)
	if isEmpty && status == http.StatusNoContent {
		return &apiTold{End: "value"}, nil
	}

	if !value.IsValid() && !isEmpty && status == http.StatusOK {
		text := string(body)

		return &apiTold{End: "value", Value: &text}, nil
	}

	return readAPIError(api.ParseError(status, body)), nil
}

func readAPIError(err error) *apiTold {
	if apiErr, ok := errors.AsType[*api.Error](err); ok {
		return &apiTold{Code: apiErr.Code, End: "refused", Message: &apiErr.Message, Status: apiErr.HTTPStatus}
	}

	var (
		netErr    net.Error
		syntaxErr *json.SyntaxError
		typeErr   *json.UnmarshalTypeError
	)

	switch {
	case errors.Is(err, api.ErrUnexpectedStatus):
		return &apiTold{End: "status"}
	case errors.Is(err, service.ErrUnknownName):
		return &apiTold{End: unknownService}
	case errors.Is(err, api.ErrInvalidResponse):
		return &apiTold{End: "invalid"}
	case errors.Is(err, api.ErrResponseTooLarge):
		return &apiTold{End: "too-large"}
	case errors.Is(err, api.ErrUnexpectedRedirect):
		return &apiTold{End: "redirect"}
	case errors.As(err, &syntaxErr), errors.As(err, &typeErr):
		return &apiTold{End: "unreadable"}
	case errors.As(err, &netErr) && netErr.Timeout():
		return &apiTold{End: "timeout"}
	default:
		return &apiTold{End: "lost"}
	}
}
