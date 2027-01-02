// A window that is red on the left and blue on the right
#import <Cocoa/Cocoa.h>

@interface Colours : NSView
@end
@implementation Colours
- (void)drawRect:(NSRect)all {
  NSRect left = self.bounds, right = self.bounds;
  left.size.width /= 2;
  right.size.width /= 2;
  right.origin.x = left.size.width;
  [[NSColor redColor] setFill];
  NSRectFill(left);
  [[NSColor blueColor] setFill];
  NSRectFill(right);
}
@end

int main() {
  @autoreleasepool {
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(40, 40, 640, 400)
                                                   styleMask:NSWindowStyleMaskTitled
                                                     backing:NSBackingStoreBuffered
                                                       defer:NO];
    window.contentView = [[Colours alloc] init];
    [window makeKeyAndOrderFront:nil];
    [NSApp run];
  }
}
