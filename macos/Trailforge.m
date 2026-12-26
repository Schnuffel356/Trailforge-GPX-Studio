#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static NSString *const editorURL = @"https://editor.trailforge.invalid/";
static NSString *const editorTitle = @"Trailforge GPX Studio";

@interface Studio : NSObject <NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler>
@property (strong) NSWindow *window;
@property (strong) WKWebView *editor;
@end

@implementation Studio

- (void)showError:(NSString *)description {
    NSAlert *alert = [NSAlert new];
    alert.messageText = editorTitle;
    alert.informativeText = description;
    [alert runModal];
}

- (void)installMenus {
    NSMenu *bar = [NSMenu new];
    NSMenu *app = [[NSMenu alloc] initWithTitle:editorTitle];
    [bar addItemWithTitle:editorTitle action:NULL keyEquivalent:@""].submenu = app;
    [app addItemWithTitle:@"Trailforge ausblenden" action:@selector(hide:) keyEquivalent:@"h"];
    [app addItemWithTitle:@"Trailforge beenden" action:@selector(terminate:) keyEquivalent:@"q"];
    NSMenu *edit = [[NSMenu alloc] initWithTitle:@"Bearbeiten"];
    [bar addItemWithTitle:edit.title action:NULL keyEquivalent:@""].submenu = edit;
    [edit addItemWithTitle:@"Ausschneiden" action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:@"Kopieren" action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:@"Einsetzen" action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:@"Alles auswählen" action:@selector(selectAll:) keyEquivalent:@"a"];
    NSMenu *windows = [[NSMenu alloc] initWithTitle:@"Fenster"];
    [bar addItemWithTitle:windows.title action:NULL keyEquivalent:@""].submenu = windows;
    [windows addItemWithTitle:@"Minimieren" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [windows addItemWithTitle:@"Schließen" action:@selector(performClose:) keyEquivalent:@"w"];
    NSApp.mainMenu = bar;
    NSApp.windowsMenu = windows;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    [self installMenus];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.defaultDataStore;
    config.preferences.elementFullscreenEnabled = YES;
    [config.userContentController addScriptMessageHandler:self name:@"saveFile"];
    NSRect screen = NSScreen.mainScreen.visibleFrame;
    NSRect bounds = NSMakeRect(0, 0, MIN(1440, screen.size.width * 0.95), MIN(940, screen.size.height * 0.9));
    self.window = [[NSWindow alloc] initWithContentRect:bounds
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable | NSWindowStyleMaskMiniaturizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = editorTitle;
    self.window.minSize = NSMakeSize(640, 450);
    self.window.releasedWhenClosed = NO;
    self.editor = [[WKWebView alloc] initWithFrame:bounds configuration:config];
    self.editor.UIDelegate = self;
    self.editor.navigationDelegate = self;
    self.window.contentView = self.editor;
    [self.window center];
    [self.window setFrameAutosaveName:@"TrailforgeMainWindow"];
    [self.window makeKeyAndOrderFront:nil];
    [self.window makeFirstResponder:self.editor];
    [NSApp activateIgnoringOtherApps:YES];
    [self loadEditor];
}

- (void)loadEditor {
    NSURL *resource = [NSBundle.mainBundle URLForResource:@"Editor" withExtension:@"html"];
    NSError *error = nil;
    NSString *html = resource ? [NSString stringWithContentsOfURL:resource encoding:NSUTF8StringEncoding error:&error] : nil;
    if (!html) {
        [self showError:error.localizedDescription ?: @"Die Editor-Datei fehlt im App-Paket."];
        return;
    }
    // Serve the bundled document to WebKit with a stable origin for IndexedDB.
    NSURLRequest *request = [NSURLRequest requestWithURL:[NSURL URLWithString:editorURL]];
    [self.editor loadSimulatedRequest:request responseHTMLString:html];
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { return YES; }

- (void)webView:(WKWebView *)view decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))reply {
    NSURL *url = action.request.URL;
    if ([url.absoluteString isEqualToString:editorURL] && (!action.targetFrame || action.targetFrame.isMainFrame)) {
        reply(WKNavigationActionPolicyAllow);
        return;
    }
    if (action.navigationType == WKNavigationTypeLinkActivated && [url.scheme.lowercaseString isEqualToString:@"https"]) {
        [NSWorkspace.sharedWorkspace openURL:url];
    }
    reply(WKNavigationActionPolicyCancel);
}

- (void)webView:(WKWebView *)view runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))reply {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.canChooseFiles = YES;
    panel.canChooseDirectories = NO;
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        reply(response == NSModalResponseOK ? panel.URLs : nil);
    }];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    WKSecurityOrigin *origin = message.frameInfo.securityOrigin;
    if (!message.frameInfo.isMainFrame || ![origin.protocol isEqualToString:@"https"] ||
        ![origin.host isEqualToString:@"editor.trailforge.invalid"] ||
        ![message.body isKindOfClass:NSDictionary.class]) return;
    NSDictionary *payload = message.body;
    NSString *name = payload[@"name"], *text = payload[@"text"];
    if (![name isKindOfClass:NSString.class] || ![text isKindOfClass:NSString.class]) return;
    NSSavePanel *panel = [NSSavePanel savePanel];
    panel.nameFieldStringValue = name.lastPathComponent;
    panel.canCreateDirectories = YES;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        if (response != NSModalResponseOK) return;
        NSError *error = nil;
        if (![text writeToURL:panel.URL atomically:YES encoding:NSUTF8StringEncoding error:&error]) {
            [self showError:error.localizedDescription];
        }
    }];
}

- (NSAlert *)alertWithMessage:(NSString *)message cancel:(BOOL)cancel {
    NSAlert *alert = [NSAlert new];
    alert.messageText = editorTitle;
    alert.informativeText = message;
    [alert addButtonWithTitle:@"OK"];
    if (cancel) [alert addButtonWithTitle:@"Abbrechen"];
    return alert;
}

- (void)webView:(WKWebView *)v runJavaScriptAlertPanelWithMessage:(NSString *)message initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))reply {
    [[self alertWithMessage:message cancel:NO] runModal];
    reply();
}

- (void)webView:(WKWebView *)v runJavaScriptConfirmPanelWithMessage:(NSString *)message initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))reply {
    reply([[self alertWithMessage:message cancel:YES] runModal] == NSAlertFirstButtonReturn);
}

- (void)webView:(WKWebView *)v runJavaScriptTextInputPanelWithPrompt:(NSString *)prompt defaultText:(NSString *)initial initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSString *))reply {
    NSAlert *alert = [self alertWithMessage:prompt cancel:YES];
    NSTextField *field = [[NSTextField alloc] initWithFrame:NSMakeRect(0, 0, 320, 24)];
    field.stringValue = initial ?: @"";
    alert.accessoryView = field;
    alert.window.initialFirstResponder = field;
    reply([alert runModal] == NSAlertFirstButtonReturn ? field.stringValue : nil);
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)view {
    [self showError:@"Die Editoransicht wurde von macOS beendet. Trailforge öffnet den zuletzt gespeicherten Projektstand."];
    [self loadEditor];
}
@end

int main(void) {
    @autoreleasepool {
        NSApplication *app = NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        __attribute__((objc_precise_lifetime)) Studio *delegate = [Studio new];
        app.delegate = delegate;
        [app run];
    }
    return 0;
}
