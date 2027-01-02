cmake_minimum_required(VERSION 3.16)
project(counter CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(MSVC)
  add_compile_options(/utf-8)
endif()

add_library(counter_code SHARED code.cpp)
set_target_properties(counter_code PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY $<TARGET_FILE_DIR:counter>
  LIBRARY_OUTPUT_DIRECTORY $<TARGET_FILE_DIR:counter>)
add_executable(counter main.cpp)
target_link_libraries(counter PRIVATE ${CMAKE_DL_LIBS})
add_dependencies(counter counter_code)
