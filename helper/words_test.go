package main

import "testing"

// Sentences as the listener wrote them down, in Telugu or Hindi letters.
func TestSpokenWords(t *testing.T) {
	for s, want := range map[string]string{
		"జో మ క్యా బత్కన్న చాత్తా క":                               "hi",
		"జొమెే క్యా బత్కన్న చాతా క తెరకు మేరే బారమ క్యా పత హె":     "hi",
		"जो तेरे को मेरे बारे में क्या पता है क्या मालूम है":       "hi",
		"అగ నిన్న చేసందిది ఎవరు":                                   "te",
		"సో తెలుగులో మాట్లాడుద్దాం ఇంకాష్ట":                        "",
		"సరే తెలుగులో మాట్లాడదాను ఇంగలీష్ లోలో చెప్తున్నమ్మా నాకు": "",
		"షాగి పేరు వే జండ్లా విదుంద కాదు ఇట్స్ వేజండ్లా":           "",
		"నాకు ఒక పాట పెట్టు":                                       "te",
		"ఆ పద్యం చదువు":                  "",
		"అటజని కాంచె భూమిసురుడంబర చుంబి": "",
		"What should I cook": "",
	} {
		if got := spokenWords(s); got != want && !(want == "" && got == "te") && !(want == "te" && got == "") {
			t.Errorf("%q: %q, not %q", s, got, want)
		}
	}
}
