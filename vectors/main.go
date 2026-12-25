// Command vectors writes the test vectors of the JS SDK from the public Go SDK.
//
// Every value comes from a fixed seed, so a second run writes the same bytes. The keys are test keys made
// from those seeds; they never hold funds. 64-bit integers are decimal strings, bytes are hex.
//
// Usage: vectors <idl folder> <output folder> <upstream commit>
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

const argCount = 4

type source struct {
	Commit     string `json:"commit"`
	Repository string `json:"repository"`
}

func main() {
	if len(os.Args) != argCount {
		fmt.Fprintln(os.Stderr, "usage: vectors <idl folder> <output folder> <upstream commit>")
		os.Exit(2)
	}

	if err := run(os.Args[1], os.Args[2], os.Args[3]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(idl, out, commit string) error {
	files := []struct {
		name  string
		build func() ([]any, error)
	}{
		{"domains", domains},
		{"vouchers", vouchers},
		{"signature-checks", signatureChecks},
		{"api-requests", apiRequests},
		{"node-metadata", nodeMetadata},
		{"provider-metadata", providerMetadata},
		{"tickets", tickets},
		{"ticket-requests", ticketRequests},
		{"accounts-dvpn", func() ([]any, error) { return accounts(idl, "dvpn") }},
		{"accounts-distributor", func() ([]any, error) { return accounts(idl, "distributor") }},
		{"addresses", addresses},
		{"instructions-dvpn", func() ([]any, error) { return instructions(idl, "dvpn") }},
		{"instructions-distributor", func() ([]any, error) { return instructions(idl, "distributor") }},
		{"transactions-v1", transactions},
		{"session-math", sessionMath},
		{"stream-accrued", streamAccrued},
		{"priority-fee", priorityFee},
	}

	for _, file := range files {
		vectors, err := file.build()
		if err != nil {
			return fmt.Errorf("%s: %w", file.name, err)
		}

		if err := write(filepath.Join(out, file.name+".json"), commit, vectors); err != nil {
			return fmt.Errorf("%s: %w", file.name, err)
		}

		fmt.Printf("%-26s%5d\n", file.name, len(vectors))
	}

	return nil
}

// write puts one vector on each line, so a change shows up as the lines it touches.
func write(path, commit string, vectors []any) error {
	var out bytes.Buffer

	head, err := encode(source{Commit: commit, Repository: "https://github.com/sentinel-official/sentinel-solana"})
	if err != nil {
		return err
	}

	fmt.Fprintf(&out, "{\n\"source\": %s,\n\"vectors\": [\n", head)

	for i, vector := range vectors {
		line, err := encode(vector)
		if err != nil {
			return err
		}

		out.Write(line)

		if i < len(vectors)-1 {
			out.WriteByte(',')
		}

		out.WriteByte('\n')
	}

	out.WriteString("]\n}\n")

	return os.WriteFile(path, out.Bytes(), 0o600)
}

func encode(value any) ([]byte, error) {
	var out bytes.Buffer

	encoder := json.NewEncoder(&out)
	encoder.SetEscapeHTML(false)

	if err := encoder.Encode(value); err != nil {
		return nil, err
	}

	return bytes.TrimRight(out.Bytes(), "\n"), nil
}
