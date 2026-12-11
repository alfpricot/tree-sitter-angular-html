package tree_sitter_angular_html_test

import (
	"os"
	"testing"

	tree_sitter_angular_html "github.com/alfpricot/tree-sitter-angular-html/bindings/go"
	tree_sitter "github.com/tree-sitter/go-tree-sitter"
)

// Parsing a whole fixture runs the external scanner along with the parser.
func TestParsesAFixtureWithoutErrors(t *testing.T) {
	source, err := os.ReadFile("../../test/fixtures/checkout-form.component.html")
	if err != nil {
		t.Fatal(err)
	}
	parser := tree_sitter.NewParser()
	defer parser.Close()
	if err := parser.SetLanguage(tree_sitter.NewLanguage(tree_sitter_angular_html.Language())); err != nil {
		t.Fatal(err)
	}
	tree := parser.Parse(source, nil)
	defer tree.Close()
	if tree.RootNode().Kind() != "document" {
		t.Errorf("root node is %q", tree.RootNode().Kind())
	}
	if tree.RootNode().HasError() {
		t.Error("the fixture parsed with errors")
	}
}
