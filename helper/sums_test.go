package main

import "testing"

func TestParseSums(t *testing.T) {
	h := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	tag, sum, err := parseSums("v245\r\n"+h+"  Sagi-Windows.zip\n"+h[:63]+"1  Sagi-Mac.tar.gz\n", "Sagi-Mac.tar.gz")
	if err != nil || tag != "v245" || sum != "sha256:"+h[:63]+"1" {
		t.Fatal(tag, sum, err)
	}
	if _, _, err := parseSums("<html>not found</html>", "Sagi-Mac.tar.gz"); err == nil {
		t.Fatal("a page that is not the file was taken")
	}
	if _, _, err := parseSums("v245\n"+h+"  Other.zip\n", "Sagi-Mac.tar.gz"); err == nil {
		t.Fatal("a missing file was taken")
	}
}
