#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p results .work
exec > >(tee results/build.log) 2>&1
xcodebuild -version
swift --version
xcodebuild -showsdks
python3 Scripts/check.py
plutil -lint Ledger.xcodeproj/project.pbxproj
swift test
shared=(-project Ledger.xcodeproj -scheme Ledger -derivedDataPath .work/DerivedData)
xcodebuild "${shared[@]}" -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
xcrun simctl list devices available -j > results/devices.json
python3 Scripts/simulators.py results/devices.json > results/phones.txt
run_sim() {
    local device="$1" mode="$2"
    [[ -n "$device" ]] || { echo "No compatible iPhone simulator"; return 1; }
    xcrun simctl bootstatus "$device" -b
    xcrun simctl ui "$device" appearance "$mode"
    if [[ "$mode" = dark ]]; then
        xcrun simctl ui "$device" content_size accessibility-medium
    else
        xcrun simctl ui "$device" content_size large
    fi
    local bundle="results/$mode-$(date +%s).xcresult"
    xcodebuild "${shared[@]}" -configuration Debug -destination "platform=iOS Simulator,id=$device" \
        -parallel-testing-enabled NO -resultBundlePath "$bundle" test
    xcrun xcresulttool export attachments --path "$bundle" --output-path "results/$mode" || echo "Open xcresult for screenshots"
    xcrun simctl shutdown "$device"
}
run_sim "$(head -n1 results/phones.txt)" light
if [[ "${EXTENDED:-true}" = true ]]; then
    run_sim "$(tail -n1 results/phones.txt)" dark
fi
