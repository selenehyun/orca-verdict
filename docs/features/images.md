# Original and modified images

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/image-changes.gif" alt="Pressing Images opens the original and modified images of a product card. Highlight marks the new divider in green on the modified image, and turning it off shows the divider in gray." width="720">

An image the change adds, replaces or deletes (PNG, JPEG, GIF, WebP) shows under its file header. When the change also updates snapshot images of a component (Playwright, Vitest, Jest or Storybook), the component’s file header has an **Images** button that opens them above the code. Side by side dims both images around the changes and marks changed pixels in green on the modified image. Turn off **Highlight** above either image to see its original colors. **Swipe** compares both images in one place, and **Open wide** gives them the full width.

## Go through the images that changed

<img src="https://github.com/selenehyun/orca-verdict/releases/download/v0.22.0/changed-images.gif" alt="The next arrow opens Refund, the second changed image in OrderSummary. Open wide keeps Refund in view, then the next arrow opens Sale in ProductCard." width="720">

With several images, **Changed** is on at first: the arrows skip images that are the same and those that come out differently on each run. **All** brings them back, with every image in its usual order. In **Open wide**, the arrows go on through the images of the whole pull request, file by file, and `Esc` returns to the file of the image you are looking at.

## Make images with Storybook

When a changed component has a Storybook story, **Make original/modified images** builds the project's Storybook on both commits and takes the images. The first time, an agent reads the repository and proposes the build command, or you type it; Verdict keeps it on this computer and runs nothing before you press the button. That runs the pull request's code on your computer in a sandbox (macOS, or Linux with bubblewrap), so it asks first. You can turn on automatic builds for GitHub pull requests from the same repository when you have run the build command before. Forks always ask. [Storybook build rules](../reference.md#images-made-with-storybook). [How an image is matched to a file](../reference.md#original-and-modified-images).

Files over 5 MiB or 50 million pixels, SVGs and Git LFS pointers stay out of the image viewer. Storybook builds need Node.js and a supported browser. They are unavailable on Windows and with Bun.
