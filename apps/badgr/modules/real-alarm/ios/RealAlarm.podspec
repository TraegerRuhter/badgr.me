Pod::Spec.new do |s|
  s.name           = 'RealAlarm'
  s.version        = '1.0.0'
  s.summary        = 'Rings through silent mode with AlarmKit'
  s.description    = 'Hands badgr.me alarms to the system alarm service on iOS 26 and later'
  s.license        = 'MIT'
  s.author         = 'badgr'
  s.homepage       = 'https://github.com/TraegerRuhter/badgr.me'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  # Older iPhones don't have it, and must still be able to open the app.
  s.weak_frameworks = 'AlarmKit'
  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
