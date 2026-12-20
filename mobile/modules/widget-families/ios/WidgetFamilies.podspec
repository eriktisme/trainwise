Pod::Spec.new do |s|
  s.name           = 'WidgetFamilies'
  s.version        = '1.0.0'
  s.summary        = 'Which sizes of the Today widget the athlete has added.'
  s.description    = 'Asks WidgetKit which sizes of the Today widget the athlete has added, for the widget_installed product event.'
  s.license        = 'UNLICENSED'
  s.author         = 'TrainWise'
  s.homepage       = 'https://trainwise.dev'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.frameworks = 'WidgetKit'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
