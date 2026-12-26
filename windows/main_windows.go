package main

import (
	_ "embed"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"runtime"

	webview "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

const title = "Trailforge GPX Studio"

//go:embed Editor.html
var editor []byte

//go:embed Notices.txt
var notices []byte

// Keep the document path stable across app upgrades for IndexedDB.
func installResource(path string, data []byte) error {
	file, err := os.CreateTemp(filepath.Dir(path), "resource-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, writeErr := file.Write(data)
	closeErr := file.Close()
	if writeErr != nil {
		return writeErr
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(file.Name(), path)
}

func run() error {
	version, err := webviewloader.GetInstalledVersion()
	if err != nil || version == "" {
		return fmt.Errorf("Microsoft Edge WebView2 konnte nicht gestartet werden. Bitte die WebView2 Evergreen Runtime installieren oder reparieren.\nhttps://developer.microsoft.com/microsoft-edge/webview2/")
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	dir := filepath.Join(cache, "Trailforge GPX Studio")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	page := filepath.Join(dir, "Editor.html")
	if err := installResource(page, editor); err != nil {
		return err
	}
	if err := installResource(filepath.Join(dir, "Lizenzhinweise.txt"), notices); err != nil {
		return err
	}

	view := webview.NewWithOptions(webview.WebViewOptions{
		DataPath:      filepath.Join(dir, "WebView2"),
		AutoFocus:     true,
		WindowOptions: webview.WindowOptions{Title: title, Width: 1280, Height: 820, Center: true, IconId: 2},
	})
	if view == nil {
		return fmt.Errorf("Das Editorfenster konnte nicht geöffnet werden.")
	}
	defer view.Destroy()
	address := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(page)}
	view.Navigate(address.String())
	view.Run()
	return nil
}

func main() {
	runtime.LockOSThread()
	if err := run(); err != nil {
		windows.MessageBox(0, windows.StringToUTF16Ptr(err.Error()), windows.StringToUTF16Ptr(title), windows.MB_ICONERROR)
	}
}
